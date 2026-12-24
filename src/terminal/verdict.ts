import type { SubmitResult } from "./engine";
import type { Refusal } from "./http";
import type { Signal } from "./sound";
import type { LogEntry } from "./store";

/** What the big panel shows after the last input. */
export type Verdict =
  | { kind: "checking"; code: string }
  | { kind: "stop"; code: string; refusal: Refusal }
  | { kind: "saved"; code: string; id: string }
  | { kind: "pass"; code: string; next: { step: string; stations: string } | null }
  | { kind: "fail"; code: string; defectCode: string }
  | { kind: "order"; code: string }
  | { kind: "lot"; lot: string; item: string };

export const SIGNAL: Record<Verdict["kind"], Signal | null> = {
  checking: null,
  stop: "bad",
  saved: "note",
  pass: "good",
  fail: "note",
  order: "note",
  lot: "note",
};

export function verdictOf(code: string, result: SubmitResult): Verdict {
  if (result.outcome === "refused_here")
    return { kind: "stop", code, refusal: { reason: result.reason, detail: result.detail } };
  if (result.outcome === "queued" || result.outcome === "held") return { kind: "saved", code, id: result.id };
  if (result.outcome === "rejected")
    return { kind: "stop", code, refusal: { reason: result.reason!, detail: result.detail } };
  return accepted(result);
}

/** A saved scan that is still on the screen turns into its result as soon as the server has answered. */
export function onceAnswered(shown: Verdict | null, log: LogEntry[]): Verdict | null {
  if (shown?.kind !== "saved") return shown;
  const answer = log.find((entry) => entry.id === shown.id);
  if (!answer || answer.outcome === "queued") return shown;
  const verdict = verdictOf(shown.code, answer);
  return verdict.kind === "saved" ? null : verdict;
}

function accepted({ type, code, defectCode, detail }: LogEntry): Verdict {
  switch (type) {
    case "pass":
      return {
        kind: "pass",
        code,
        next: detail.next ? { step: String(detail.next), stations: String(detail.stations) } : null,
      };
    case "fail":
      return { kind: "fail", code, defectCode: defectCode ?? "" };
    case "start_order":
      return { kind: "order", code };
    case "load_lot":
      return { kind: "lot", lot: String(detail.lot), item: String(detail.item) };
  }
}
