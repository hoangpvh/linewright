import { describe, expect, it } from "vitest";
import { currentShift, expectedOutput, localDate, onBreak, type Shift, workingMs } from "@/domain/shift";

const HANOI = "Asia/Ho_Chi_Minh";
const day: Shift = {
  id: "d",
  name: "Day",
  startMinute: 480,
  endMinute: 1200,
  breakStartMinute: 720,
  breakMinutes: 60,
};
const night: Shift = {
  id: "n",
  name: "Night",
  startMinute: 1200,
  endMinute: 480,
  breakStartMinute: 0,
  breakMinutes: 60,
};
const at = (iso: string) => new Date(iso);

describe("currentShift", () => {
  it("finds the day shift in the time zone of the workshop", () => {
    const window = currentShift([day, night], at("2026-12-24T09:00:00+07:00"), HANOI);
    expect(window).toMatchObject({
      shiftId: "d",
      running: true,
      start: at("2026-12-24T08:00:00+07:00"),
      end: at("2026-12-24T20:00:00+07:00"),
    });
  });

  it("keeps a night shift together after midnight, with its break", () => {
    const window = currentShift([day, night], at("2026-12-25T02:00:00+07:00"), HANOI)!;
    expect(window).toMatchObject({
      shiftId: "n",
      running: true,
      start: at("2026-12-24T20:00:00+07:00"),
      end: at("2026-12-25T08:00:00+07:00"),
    });
    expect(window.breakStart).toEqual(at("2026-12-25T00:00:00+07:00"));
    expect(onBreak(window, at("2026-12-25T00:30:00+07:00"))).toBe(true);
  });

  it("falls back to the last finished shift", () => {
    expect(currentShift([day], at("2026-12-25T05:00:00+07:00"), HANOI)).toMatchObject({
      shiftId: "d",
      running: false,
      end: at("2026-12-24T20:00:00+07:00"),
    });
    expect(currentShift([], at("2026-12-25T05:00:00+07:00"), HANOI)).toBeNull();
  });

  it("measures real hours across a clock change", () => {
    const window = currentShift([night], at("2026-03-29T05:00:00+02:00"), "Europe/Berlin")!;
    expect((window.end.getTime() - window.start.getTime()) / 3_600_000).toBe(11);
  });

  it("switches exactly at the boundary", () => {
    expect(currentShift([day, night], at("2026-12-24T20:00:00+07:00"), HANOI)).toMatchObject({
      shiftId: "n",
    });
  });
});

describe("expected output", () => {
  const window = currentShift([day], at("2026-12-24T09:00:00+07:00"), HANOI)!;
  it("grows with working time and stands still during the break", () => {
    expect(expectedOutput(window, 1100, at("2026-12-24T09:00:00+07:00"))).toBe(100);
    expect(expectedOutput(window, 1100, at("2026-12-24T12:00:00+07:00"))).toBe(400);
    expect(expectedOutput(window, 1100, at("2026-12-24T12:59:00+07:00"))).toBe(400);
    expect(expectedOutput(window, 1100, at("2026-12-24T14:00:00+07:00"))).toBe(500);
  });
  it("never passes the target", () => {
    expect(expectedOutput(window, 1100, at("2026-12-25T14:00:00+07:00"))).toBe(1100);
    expect(workingMs(window, window.start)).toBe(0);
  });
});

it("uses the local calendar day", () => {
  expect(localDate(at("2026-12-24T18:00:00Z"), HANOI)).toBe("2026-12-25");
});
