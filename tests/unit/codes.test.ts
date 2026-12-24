import { describe, expect, it } from "vitest";
import { stationSignal } from "@/domain/board";
import { classify, labelText, orderCode, parseSerial, serialNumber } from "@/domain/codes";

describe("labels", () => {
  it("round-trips every label it prints", () => {
    expect(classify(labelText.lot("LED-7"))).toEqual({ kind: "lot", code: "LED-7" });
    expect(classify(labelText.badge("OP-01"))).toEqual({ kind: "badge", code: "OP-01" });
    expect(classify(labelText.order("WO2612-001"))).toEqual({ kind: "order", code: "WO2612-001" });
    expect(classify(labelText.defect("COLD"))).toEqual({ kind: "defect", code: "COLD" });
    expect(classify(labelText.pass)).toEqual({ kind: "pass" });
  });
  it("reads anything else as a serial number or refuses it", () => {
    expect(classify(" wo2612-001-0042 ")).toEqual({ kind: "unit", code: "WO2612-001-0042" });
    expect(classify("HTTP://X")).toMatchObject({ kind: "unreadable" });
    expect(classify("")).toMatchObject({ kind: "unreadable" });
    expect(classify("LOT:")).toMatchObject({ kind: "unreadable" });
  });
  it("builds and parses serial numbers", () => {
    expect(serialNumber(orderCode("2612", 7), 42)).toBe("WO2612-007-0042");
    expect(parseSerial("WO2612-007-0042")).toEqual({ orderCode: "WO2612-007", number: 42 });
    expect(parseSerial("LED7")).toBeNull();
  });
});

describe("stationSignal", () => {
  const base = {
    now: 1_000_000_000,
    shiftRunning: true,
    onBreak: false,
    countFrom: 0,
    waiting: 3,
    lastScanAt: 999_900_000,
    terminalSeenAt: 999_990_000,
    stallMinutes: 10,
  };
  it("separates stalled, starved, offline and idle", () => {
    expect(stationSignal(base)).toBe("running");
    expect(stationSignal({ ...base, lastScanAt: base.now - 700_000 })).toBe("stalled");
    expect(stationSignal({ ...base, lastScanAt: base.now - 700_000, waiting: 0 })).toBe("starved");
    expect(stationSignal({ ...base, terminalSeenAt: base.now - 61_000 })).toBe("offline");
    expect(stationSignal({ ...base, terminalSeenAt: null })).toBe("offline");
    expect(stationSignal({ ...base, onBreak: true })).toBe("idle");
  });
  it("does not blame a station for time before the shift or during the break", () => {
    expect(stationSignal({ ...base, lastScanAt: null, countFrom: base.now - 60_000 })).toBe("running");
  });
});
