import type { StepKind, UnitStatus } from "@/server/db/schema";

export type RejectReason =
  | "unknown_label"
  | "unknown_operator"
  | "unknown_order"
  | "unknown_lot"
  | "unknown_defect"
  | "no_order_started"
  | "order_not_open"
  | "order_not_here"
  | "wrong_order"
  | "wrong_line"
  | "not_on_route"
  | "already_done"
  | "step_skipped"
  | "in_repair"
  | "scrapped"
  | "voided"
  | "completed"
  | "material_missing"
  | "lot_blocked"
  | "lot_not_needed"
  | "dismissed";

export type Detail = Record<string, string | number | null>;
export type Rejection = { ok: false; reason: RejectReason; detail: Detail };

export type Step = {
  seq: number;
  name: string;
  kind: StepKind;
  stationIds: string[];
  stationCodes: string[];
};
export type StepMaterial = { itemId: string; itemCode: string; stepSeq: number | null; qtyPerUnit: string };
export type LoadedLot = { itemId: string; lotId: string; lotCode: string; blockReason: string | null };

export type UnitView = {
  serial: string;
  status: UnitStatus;
  nextSeq: number | null;
  reworkCount: number;
  orderId: string;
  orderCode: string;
  orderOpen: boolean;
  lineId: string;
  lineCode: string;
};

export type StationView = { id: string; lineId: string; currentOrder: { id: string; code: string } | null };

export type UnitScan = {
  result: "pass" | "fail";
  unit: UnitView | null;
  station: StationView;
  steps: Step[];
  materials: StepMaterial[];
  loaded: LoadedLot[];
};

export type UnitChange = {
  status: UnitStatus;
  nextSeq: number | null;
  finished: boolean;
};

export type Acceptance = {
  ok: true;
  step: Step;
  change: UnitChange;
  consume: { itemId: string; lotId: string; qty: string }[];
};

const reject = (reason: RejectReason, detail: Detail = {}): Rejection => ({ ok: false, reason, detail });

/** Decides whether a unit may pass or fail at a station. Pure: the caller holds the lock and stores the result. */
export function decideUnitScan(scan: UnitScan): Acceptance | Rejection {
  const { unit, station, steps } = scan;
  if (!unit) return reject("unknown_label");
  if (unit.lineId !== station.lineId)
    return reject("wrong_line", { order: unit.orderCode, line: unit.lineCode });

  const settled = settledRejection(unit);
  if (settled) return settled;

  if (!unit.orderOpen) return reject("order_not_open", { order: unit.orderCode });
  if (!station.currentOrder) return reject("no_order_started", { order: unit.orderCode });
  const returningFromRepair = unit.reworkCount > 0;
  if (station.currentOrder.id !== unit.orderId && !returningFromRepair) {
    return reject("wrong_order", { order: unit.orderCode, running: station.currentOrder.code });
  }

  const step = steps.find((s) => s.seq === unit.nextSeq);
  if (!step) throw new Error(`Unit ${unit.serial} waits for a step that is not on its route`);
  if (!step.stationIds.includes(station.id)) return misplaced(step, station, steps);

  if (scan.result === "fail") {
    return {
      ok: true,
      step,
      change: { status: "in_repair", nextSeq: step.seq, finished: false },
      consume: [],
    };
  }

  const consume: Acceptance["consume"] = [];
  for (const material of scan.materials.filter((m) => m.stepSeq === step.seq)) {
    const lot = scan.loaded.find((l) => l.itemId === material.itemId);
    if (!lot) return reject("material_missing", { item: material.itemCode });
    if (lot.blockReason !== null) {
      return reject("lot_blocked", { lot: lot.lotCode, item: material.itemCode, why: lot.blockReason });
    }
    consume.push({ itemId: material.itemId, lotId: lot.lotId, qty: material.qtyPerUnit });
  }

  const following = steps.filter((s) => s.seq > step.seq).sort((a, b) => a.seq - b.seq)[0];
  const change: UnitChange = following
    ? { status: "in_process", nextSeq: following.seq, finished: false }
    : { status: "completed", nextSeq: null, finished: true };
  return { ok: true, step, change, consume };
}

function settledRejection(unit: UnitView): Rejection | null {
  switch (unit.status) {
    case "in_repair":
      return reject("in_repair");
    case "scrapped":
      return reject("scrapped");
    case "voided":
      return reject("voided", { order: unit.orderCode });
    case "completed":
      return reject("completed");
    default:
      return null;
  }
}

function misplaced(expected: Step, station: StationView, steps: Step[]): Rejection {
  const here = steps.filter((s) => s.stationIds.includes(station.id));
  if (!here.length)
    return reject("not_on_route", { step: expected.name, stations: expected.stationCodes.join(", ") });
  const later = here.some((s) => s.seq > expected.seq);
  if (later)
    return reject("step_skipped", { step: expected.name, stations: expected.stationCodes.join(", ") });
  return reject("already_done", { step: here.at(-1)!.name });
}

/** Refusals that a scan still travelling from another offline station could turn into an acceptance. */
export function mayResolveLater(reason: RejectReason): boolean {
  return reason === "step_skipped";
}

export type RepairInput = {
  status: UnitStatus;
  failedSeq: number;
  reworkCount: number;
  reworkLimit: number;
  steps: { seq: number }[];
};
export type RepairProblem = "not_in_repair" | "rework_limit" | "bad_return_step";

export function decideRework(
  input: RepairInput,
  returnSeq: number,
): { ok: true } | { ok: false; problem: RepairProblem } {
  if (input.status !== "in_repair") return { ok: false, problem: "not_in_repair" };
  if (input.reworkCount >= input.reworkLimit) return { ok: false, problem: "rework_limit" };
  const known = input.steps.some((s) => s.seq === returnSeq);
  if (!known || returnSeq > input.failedSeq) return { ok: false, problem: "bad_return_step" };
  return { ok: true };
}
