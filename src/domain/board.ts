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
