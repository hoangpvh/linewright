import { describe, expect, it } from "vitest";
import { decideRework, decideUnitScan, type Step, type UnitScan, type UnitView } from "@/domain/scan";

const steps: Step[] = [
  { seq: 10, name: "Place board", kind: "process", stationIds: ["a1"], stationCodes: ["A1"] },
  { seq: 20, name: "Fit housing", kind: "process", stationIds: ["a2"], stationCodes: ["A2"] },
  { seq: 30, name: "Function test", kind: "inspect", stationIds: ["t1", "t2"], stationCodes: ["T1", "T2"] },
];
const unit = (over: Partial<UnitView> = {}): UnitView => ({
  serial: "WO2612-001-0001",
  status: "waiting",
  nextSeq: 10,
  reworkCount: 0,
  orderId: "o1",
  orderCode: "WO2612-001",
  orderOpen: true,
  lineId: "l1",
  lineCode: "L1",
  ...over,
});
const scan = (stationId: string, over: Partial<UnitScan> = {}): UnitScan => ({
  result: "pass",
  unit: unit(),
  station: { id: stationId, lineId: "l1", currentOrder: { id: "o1", code: "WO2612-001" } },
  steps,
  materials: [],
  loaded: [],
  ...over,
});

describe("decideUnitScan", () => {
  it("moves a unit to the next step", () => {
    expect(decideUnitScan(scan("a1"))).toMatchObject({
      ok: true,
      step: { seq: 10 },
      change: { status: "in_process", nextSeq: 20, finished: false },
    });
  });

  it("completes a unit at the last step, at any station allowed for it", () => {
    for (const station of ["t1", "t2"]) {
      expect(
        decideUnitScan(scan(station, { unit: unit({ status: "in_process", nextSeq: 30 }) })),
      ).toMatchObject({
        ok: true,
        change: { status: "completed", nextSeq: null, finished: true },
      });
    }
  });

  it("refuses a skipped step and names where to go", () => {
    expect(decideUnitScan(scan("t1"))).toEqual({
      ok: false,
      reason: "step_skipped",
      detail: { step: "Place board", stations: "A1" },
    });
  });

  it("refuses a repeat", () => {
    expect(decideUnitScan(scan("a1", { unit: unit({ status: "in_process", nextSeq: 20 }) }))).toMatchObject({
      reason: "already_done",
    });
  });

  it("refuses a unit from another order until the station changes over", () => {
    const station = { id: "a1", lineId: "l1", currentOrder: { id: "o2", code: "WO2612-002" } };
    expect(decideUnitScan(scan("a1", { station }))).toEqual({
      ok: false,
      reason: "wrong_order",
      detail: { order: "WO2612-001", running: "WO2612-002" },
    });
    expect(decideUnitScan(scan("a1", { station, unit: unit({ reworkCount: 1 }) }))).toMatchObject({
      ok: true,
    });
  });

  it.each([
    [{ status: "in_repair" as const }, "in_repair"],
    [{ status: "scrapped" as const, nextSeq: null }, "scrapped"],
    [{ status: "voided" as const, nextSeq: null }, "voided"],
    [{ status: "completed" as const, nextSeq: null }, "completed"],
    [{ lineId: "l2", lineCode: "L2" }, "wrong_line"],
    [{ orderOpen: false }, "order_not_open"],
  ])("refuses %o as %s", (over, reason) => {
    expect(decideUnitScan(scan("a1", { unit: unit(over) }))).toMatchObject({ ok: false, reason });
  });

  it("refuses a label it does not know, a station off the route and a station without an order", () => {
    expect(decideUnitScan(scan("a1", { unit: null }))).toMatchObject({ reason: "unknown_label" });
    expect(decideUnitScan(scan("x9"))).toMatchObject({ reason: "not_on_route" });
    expect(
      decideUnitScan(scan("a1", { station: { id: "a1", lineId: "l1", currentOrder: null } })),
    ).toMatchObject({ reason: "no_order_started" });
  });

  it("needs a usable lot for each traced material, only when passing", () => {
    const materials = [{ itemId: "led", itemCode: "LED", stepSeq: 10, qtyPerUnit: "12" }];
    const lot = { itemId: "led", lotId: "x", lotCode: "LED-7", blockReason: null };
    expect(decideUnitScan(scan("a1", { materials }))).toEqual({
      ok: false,
      reason: "material_missing",
      detail: { item: "LED" },
    });
    expect(decideUnitScan(scan("a1", { materials, result: "fail" }))).toMatchObject({
      ok: true,
      change: { status: "in_repair", nextSeq: 10 },
    });
    expect(
      decideUnitScan(scan("a1", { materials, loaded: [{ ...lot, blockReason: "Wrong polarity" }] })),
    ).toMatchObject({ reason: "lot_blocked" });
    expect(decideUnitScan(scan("a1", { materials, loaded: [lot] }))).toMatchObject({
      ok: true,
      consume: [{ lotId: "x", qty: "12" }],
    });
  });
});

describe("decideRework", () => {
  const input = { status: "in_repair" as const, failedSeq: 30, reworkCount: 0, reworkLimit: 2, steps };
  it("returns a unit to the failed step or an earlier one", () => {
    expect(decideRework(input, 30)).toEqual({ ok: true });
    expect(decideRework(input, 10)).toEqual({ ok: true });
  });
  it("refuses a later or unknown step, a unit not in repair and one at its limit", () => {
    expect(decideRework({ ...input, failedSeq: 20 }, 30)).toMatchObject({ problem: "bad_return_step" });
    expect(decideRework(input, 15)).toMatchObject({ problem: "bad_return_step" });
    expect(decideRework({ ...input, status: "in_process" }, 30)).toMatchObject({ problem: "not_in_repair" });
    expect(decideRework({ ...input, reworkCount: 2 }, 30)).toMatchObject({ problem: "rework_limit" });
  });
});
