import { describe, expect, it } from "vitest";
import {
  advance,
  completeTyped,
  type Flow,
  findOrder,
  IDLE,
  type Input,
  judgesHere,
  whatIsMissing,
} from "@/terminal/flow";
import type { StationOrder, StationState } from "@/terminal/protocol";

const unit = (code: string): Input => ({ kind: "unit", code });

function follow(judges: boolean, ...inputs: Input[]) {
  let flow: Flow = IDLE;
  const effects = [];
  for (const input of inputs) {
    const next = advance(flow, input, judges);
    flow = next.flow;
    effects.push(next.effect);
  }
  return { flow, effects, last: effects.at(-1) };
}

describe("station flow", () => {
  it("records a pass with one scan at a work step", () => {
    expect(follow(false, unit("A")).last).toEqual({ do: "submit", type: "pass", code: "A" });
  });
  it("asks for a result at an inspection step", () => {
    expect(follow(true, unit("A"))).toMatchObject({
      flow: { at: "judging", serial: "A" },
      last: { do: "peek", serial: "A" },
    });
    expect(follow(true, unit("A"), { kind: "pass" })).toMatchObject({
      flow: IDLE,
      last: { do: "submit", type: "pass", code: "A" },
    });
    expect(follow(true, unit("A"), { kind: "defect", code: "COLD" })).toMatchObject({
      flow: IDLE,
      last: { do: "submit", type: "fail", code: "A", defectCode: "COLD" },
    });
  });
  it("never gives the result of one unit to another", () => {
    const { flow, last } = follow(true, unit("A"), unit("B"));
    expect(last).toEqual({ do: "refuse", code: "B", reason: "finish_first" });
    expect(flow).toEqual({ at: "judging", serial: "A" });
  });
  it("treats a double scan of the open unit as one", () => {
    expect(follow(true, unit("A"), unit("A")).last).toEqual({ do: "nothing" });
  });
  it("accepts the defect before the unit, for one unit only", () => {
    const { effects, flow } = follow(false, { kind: "defect", code: "COLD" }, unit("A"), unit("B"));
    expect(effects.slice(1)).toEqual([
      { do: "submit", type: "fail", code: "A", defectCode: "COLD" },
      { do: "submit", type: "pass", code: "B" },
    ]);
    expect(flow).toEqual(IDLE);
  });
  it("refuses a pass card without a unit and labels it does not know", () => {
    expect(follow(true, { kind: "pass" }).last).toMatchObject({ reason: "scan_unit_first" });
    expect(follow(true, { kind: "unreadable", raw: "???" }).last).toMatchObject({ reason: "unreadable" });
  });
  it("lets a badge or a lot through while a unit is open", () => {
    const badge = follow(true, unit("A"), { kind: "badge", code: "OP-01" });
    expect(badge).toMatchObject({ flow: { at: "judging", serial: "A" }, last: { do: "sign_in" } });
    const lot = follow(true, unit("A"), { kind: "lot", code: "LED-7" });
    expect(lot).toMatchObject({ flow: { at: "judging", serial: "A" }, last: { type: "load_lot" } });
  });
  it("drops the open unit when another order starts or the operator cancels", () => {
    expect(follow(true, unit("A"), { kind: "order", code: "WO2612-001" }).flow).toEqual(IDLE);
    expect(follow(true, unit("A"), { kind: "cancel" })).toMatchObject({
      flow: IDLE,
      last: { do: "nothing" },
    });
  });
});

const order: StationOrder = {
  code: "WO2612-001",
  itemCode: "LAMP",
  itemName: "Lamp",
  qty: 10,
  completed: 0,
  route: [
    { seq: 10, name: "Solder", kind: "process", here: true, stations: ["S1"], waiting: 3 },
    { seq: 20, name: "Test", kind: "inspect", here: false, stations: ["T1"], waiting: 0 },
  ],
  materials: [{ itemCode: "LED", itemName: "Diode" }],
} as unknown as StationOrder;
const state = {
  orders: [order],
  currentOrder: order.code,
  loaded: [],
} as unknown as StationState;

describe("what the station needs next", () => {
  const ready = { signedIn: true, online: true };
  it("asks for the operator, then the order, then the material", () => {
    expect(whatIsMissing(state, order, { signedIn: false, online: true })).toEqual({ what: "operator" });
    expect(whatIsMissing(state, null, ready)).toEqual({ what: "order" });
    expect(whatIsMissing(state, order, ready)).toMatchObject({ what: "material", itemCode: "LED" });
  });
  it("does not count a blocked lot as loaded", () => {
    const lot = { itemCode: "LED", lotCode: "LED-7", blocked: true } as StationState["loaded"][number];
    expect(whatIsMissing({ ...state, loaded: [lot] }, order, ready)).toMatchObject({ what: "material" });
    expect(whatIsMissing({ ...state, loaded: [{ ...lot, blocked: false }] }, order, ready)).toBeNull();
  });
  it("does not claim that material is missing while offline", () => {
    expect(whatIsMissing(state, order, { signedIn: true, online: false })).toBeNull();
  });
  it("asks for a result only where this station inspects", () => {
    expect(judgesHere(order)).toBe(false);
    expect(judgesHere(findOrder(state, "WO2612-009"))).toBe(false);
  });
});

describe("typed codes", () => {
  it("completes the number of a unit of the running order", () => {
    expect(completeTyped("42", "WO2612-001")).toBe("WO2612-001-0042");
    expect(completeTyped("wo2612-001-0007", "WO2612-001")).toBe("WO2612-001-0007");
    expect(completeTyped("42", null)).toBe("42");
  });
});
