import { expectedOutput, onBreak, type ShiftWindow } from "./shift";
export type StationSignal = "running" | "stalled" | "starved" | "offline" | "idle";

export const OFFLINE_AFTER_MS = 60_000;

/**
 * Stalled means units are waiting and nothing moves. Starved means nothing is waiting, so the cause is upstream.
 * Time without scans is counted from the shift start or the end of the break, not across them.
 */
export function stationSignal(input: {
  now: number;
  shiftRunning: boolean;
  onBreak: boolean;
  countFrom: number;
  waiting: number;
  lastScanAt: number | null;
  terminalSeenAt: number | null;
  stallMinutes: number;
}): StationSignal {
  if (!input.shiftRunning || input.onBreak) return "idle";
  if (input.terminalSeenAt === null || input.now - input.terminalSeenAt > OFFLINE_AFTER_MS) return "offline";
  if (input.waiting === 0) return "starved";
  const quietSince = Math.max(input.countFrom, input.lastScanAt ?? 0);
  return input.now - quietSince > input.stallMinutes * 60_000 ? "stalled" : "running";
}

export type BoardStation = {
  id: string;
  code: string;
  name: string;
  order: string | null;
  inspects: boolean;
  passed: number;
  firstTries: number;
  firstPasses: number;
  waiting: number;
  lastScanAt: number | null;
  terminalSeenAt: number | null;
};

export type BoardSnapshot = {
  at: number;
  workspace: { name: string; timezone: string };
  line: { id: string; code: string; name: string; stallMinutes: number };
  shift: {
    name: string;
    start: number;
    end: number;
    breakStart: number | null;
    breakEnd: number | null;
    target: number;
  } | null;
  output: number;
  scrapped: number;
  finishedClean: number;
  finished: number;
  inRepair: number;
  held: number;
  hours: { start: number; output: number }[];
  defects: { code: string; name: string; count: number }[];
  stations: BoardStation[];
  orders: {
    code: string;
    itemCode: string;
    itemName: string;
    qty: number;
    completed: number;
    scrapped: number;
  }[];
};

/** How the output compares with the plan at this moment. Null when no shift is running. */
export function expectedNow(
  { shift, at }: Pick<BoardSnapshot, "shift"> & { at: number },
  now = at,
): number | null {
  if (!shift || now >= shift.end) return null;
  return expectedOutput(shiftWindow(shift), shift.target, new Date(now));
}

export function shiftWindow(shift: NonNullable<BoardSnapshot["shift"]>): ShiftWindow {
  return {
    shiftId: "",
    name: shift.name,
    start: new Date(shift.start),
    end: new Date(shift.end),
    breakStart: shift.breakStart ? new Date(shift.breakStart) : null,
    breakEnd: shift.breakEnd ? new Date(shift.breakEnd) : null,
    running: true,
  };
}

export function stationSignals(board: BoardSnapshot, now: number): Map<string, StationSignal> {
  const window = board.shift && shiftWindow(board.shift);
  const signal = (station: BoardStation) =>
    stationSignal({
      now,
      shiftRunning: Boolean(window && now < window.end.getTime()),
      onBreak: Boolean(window && onBreak(window, new Date(now))),
      countFrom: window
        ? Math.max(
            window.start.getTime(),
            window.breakEnd && now >= window.breakEnd.getTime() ? window.breakEnd.getTime() : 0,
          )
        : now,
      waiting: station.waiting,
      lastScanAt: station.lastScanAt,
      terminalSeenAt: station.terminalSeenAt,
      stallMinutes: board.line.stallMinutes,
    });
  return new Map(board.stations.map((station) => [station.id, signal(station)]));
}

export type HourBar = { start: number; output: number; plan: number; state: "past" | "running" | "ahead" };

export function hourBars(board: BoardSnapshot, now: number): HourBar[] {
  const { shift, hours } = board;
  if (!shift) return [];
  const window = shiftWindow(shift);
  const planAt = (time: number) => expectedOutput(window, shift.target, new Date(Math.min(time, shift.end)));
  return hours.map(({ start, output }) => {
    const end = start + 3_600_000;
    return {
      start,
      output,
      plan: planAt(end) - planAt(start),
      state: now >= end ? "past" : now >= start ? "running" : "ahead",
    };
  });
}

export function yieldPercent(good: number, all: number): number | null {
  return all ? Math.round((1000 * good) / all) / 10 : null;
}
