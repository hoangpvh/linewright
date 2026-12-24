import { normalizeCode, type Scanned, serialNumber } from "@/domain/codes";
import type { LocalReason, StationOrder, StationState } from "./protocol";

/** What the operator is in the middle of. An inspector holds a unit and judges it; a defect can also be chosen first. */
export type Flow = { at: "idle" } | { at: "judging"; serial: string } | { at: "armed"; defectCode: string };

export type Input = Scanned | { kind: "cancel" };

export type Effect =
  | { do: "nothing" }
  | { do: "submit"; type: "pass" | "fail"; code: string; defectCode?: string }
  | { do: "submit"; type: "start_order" | "load_lot"; code: string }
  | { do: "sign_in"; badge: string }
  | { do: "peek"; serial: string }
  | { do: "refuse"; code: string; reason: LocalReason };

export const IDLE: Flow = { at: "idle" };

type Next = { flow: Flow; effect: Effect };

/** One table for every way to give input: scanner, camera, touch and typed code. */
export function advance(flow: Flow, input: Input, judges: boolean): Next {
  const stay = (effect: Effect): Next => ({ flow, effect });
  switch (input.kind) {
    case "badge":
      return stay({ do: "sign_in", badge: input.code });
    case "lot":
      return stay({ do: "submit", type: "load_lot", code: input.code });
    case "order":
      return { flow: IDLE, effect: { do: "submit", type: "start_order", code: input.code } };
    case "unit":
      return unitScanned(flow, input.code, judges);
    case "pass":
      return flow.at === "judging"
        ? { flow: IDLE, effect: { do: "submit", type: "pass", code: flow.serial } }
        : stay({ do: "refuse", code: "", reason: "scan_unit_first" });
    case "defect":
      return flow.at === "judging"
        ? {
            flow: IDLE,
            effect: { do: "submit", type: "fail", code: flow.serial, defectCode: input.code },
          }
        : { flow: { at: "armed", defectCode: input.code }, effect: { do: "nothing" } };
    case "unreadable":
      return stay({ do: "refuse", code: input.raw, reason: "unreadable" });
    case "cancel":
      return { flow: IDLE, effect: { do: "nothing" } };
  }
}

function unitScanned(flow: Flow, serial: string, judges: boolean): Next {
  if (flow.at === "armed")
    return {
      flow: IDLE,
      effect: { do: "submit", type: "fail", code: serial, defectCode: flow.defectCode },
    };
  if (flow.at === "judging") {
    if (flow.serial === serial) return { flow, effect: { do: "nothing" } };
    return { flow, effect: { do: "refuse", code: serial, reason: "finish_first" } };
  }
  if (judges) return { flow: { at: "judging", serial }, effect: { do: "peek", serial } };
  return { flow, effect: { do: "submit", type: "pass", code: serial } };
}

export function findOrder(state: StationState | null, code: string | null): StationOrder | null {
  return state?.orders.find((order) => order.code === code) ?? null;
}

/** An inspection step asks for a result. At a work step, scanning a unit already means that the work is done. */
export function judgesHere(order: StationOrder | null): boolean {
  return Boolean(order?.route.some((step) => step.here && step.kind === "inspect"));
}

export type Missing =
  { what: "operator" } | { what: "order" } | { what: "material"; itemCode: string; itemName: string } | null;

/**
 * The one thing that still keeps this station from scanning units. Offline, the tablet cannot tell which material a
 * lot belongs to, so it does not claim that one is missing.
 */
export function whatIsMissing(
  state: StationState,
  order: StationOrder | null,
  { signedIn, online }: { signedIn: boolean; online: boolean },
): Missing {
  if (!signedIn) return { what: "operator" };
  if (!order) return { what: "order" };
  if (!online) return null;
  const missing = order.materials.find(
    ({ itemCode }) => !state.loaded.some((lot) => lot.itemCode === itemCode && !lot.blocked),
  );
  return missing ? { what: "material", ...missing } : null;
}

/** With a damaged label, the number of the unit is enough: "42" is unit 0042 of the running order. */
export function completeTyped(text: string, runningOrderCode: string | null): string {
  const typed = normalizeCode(text);
  return runningOrderCode && /^\d{1,4}$/.test(typed) ? serialNumber(runningOrderCode, Number(typed)) : typed;
}
