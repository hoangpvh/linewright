import { describe, expect, it } from "vitest";
import type { LogEntry } from "@/terminal/store";
import { onceAnswered, type Verdict } from "@/terminal/verdict";

const saved: Verdict = { kind: "saved", code: "WO1-0001", id: "scan-1" };
const answer = (change: Partial<LogEntry>): LogEntry => ({
  id: "scan-1",
  at: 0,
  type: "pass",
  code: "WO1-0001",
  defectCode: null,
  outcome: "accepted",
  reason: null,
  detail: {},
  needsAttention: false,
  ...change,
});

describe("a saved scan on the screen", () => {
  it("stays until its own answer is there", () => {
    expect(onceAnswered(saved, [])).toBe(saved);
    expect(onceAnswered(saved, [answer({ id: "another scan" })])).toBe(saved);
    expect(onceAnswered(saved, [answer({ outcome: "queued" })])).toBe(saved);
  });
  it("turns into the result", () => {
    expect(onceAnswered(saved, [answer({})])).toEqual({ kind: "pass", code: "WO1-0001", next: null });
    expect(onceAnswered(saved, [answer({ outcome: "rejected", reason: "already_done" })])).toMatchObject({
      kind: "stop",
      refusal: { reason: "already_done" },
    });
  });
  it("leaves when the server keeps it for later", () => {
    expect(onceAnswered(saved, [answer({ outcome: "held" })])).toBeNull();
  });
  it("does not touch what else is shown", () => {
    const order: Verdict = { kind: "order", code: "WO1" };
    expect(onceAnswered(order, [answer({})])).toBe(order);
    expect(onceAnswered(null, [answer({})])).toBeNull();
  });
});
