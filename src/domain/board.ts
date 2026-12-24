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
