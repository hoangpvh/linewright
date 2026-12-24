const MINUTE = 60_000;
const DAY_MINUTES = 1440;

export type Shift = {
  id: string;
  name: string;
  startMinute: number;
  endMinute: number;
  breakStartMinute: number | null;
  breakMinutes: number;
};

export type ShiftWindow = {
  shiftId: string;
  name: string;
  start: Date;
  end: Date;
  breakStart: Date | null;
  breakEnd: Date | null;
  running: boolean;
};

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function wallClock(at: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
}

function offsetMs(at: Date, timeZone: string): number {
  const w = wallClock(at, timeZone);
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant when clocks in the zone show this minute of this day. Minutes may run past midnight. */
export function zonedInstant(
  day: { year: number; month: number; day: number },
  minute: number,
  timeZone: string,
): Date {
  const naive = Date.UTC(day.year, day.month - 1, day.day, 0, minute);
  const guess = naive - offsetMs(new Date(naive), timeZone);
  return new Date(naive - offsetMs(new Date(guess), timeZone));
}

export function localDate(at: Date, timeZone: string): string {
  const w = wallClock(at, timeZone);
  return `${w.year}-${String(w.month).padStart(2, "0")}-${String(w.day).padStart(2, "0")}`;
}

function windowOn(
  shift: Shift,
  day: { year: number; month: number; day: number },
  timeZone: string,
  now: Date,
): ShiftWindow {
  const endMinute = shift.endMinute > shift.startMinute ? shift.endMinute : shift.endMinute + DAY_MINUTES;
  const start = zonedInstant(day, shift.startMinute, timeZone);
  const end = zonedInstant(day, endMinute, timeZone);
  let breakStart: Date | null = null;
  let breakEnd: Date | null = null;
  if (shift.breakStartMinute !== null && shift.breakMinutes > 0) {
    const minute =
      shift.breakStartMinute >= shift.startMinute
        ? shift.breakStartMinute
        : shift.breakStartMinute + DAY_MINUTES;
    breakStart = zonedInstant(day, minute, timeZone);
    breakEnd = new Date(breakStart.getTime() + shift.breakMinutes * MINUTE);
  }
  return {
    shiftId: shift.id,
    name: shift.name,
    start,
    end,
    breakStart,
    breakEnd,
    running: start <= now && now < end,
  };
}

/** The shift running now, or the one that ended last when nobody is working. */
export function currentShift(shifts: Shift[], now: Date, timeZone: string): ShiftWindow | null {
  const today = wallClock(now, timeZone);
  const days = [0, -1, -2].map((back) => {
    const d = new Date(Date.UTC(today.year, today.month - 1, today.day + back));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
  });
  const started = shifts
    .flatMap((shift) => days.map((day) => windowOn(shift, day, timeZone, now)))
    .filter((window) => window.start <= now);
  const running = started.filter((w) => w.running).sort((a, b) => b.start.getTime() - a.start.getTime());
  return running[0] ?? started.sort((a, b) => b.end.getTime() - a.end.getTime())[0] ?? null;
}

function overlap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, Math.min(aEnd, bEnd) - Math.max(aStart, bStart));
}

export function workingMs(window: ShiftWindow, until: Date): number {
  const start = window.start.getTime();
  const end = Math.min(until.getTime(), window.end.getTime());
  if (end <= start) return 0;
  const pause =
    window.breakStart && window.breakEnd
      ? overlap(start, end, window.breakStart.getTime(), window.breakEnd.getTime())
      : 0;
  return end - start - pause;
}

export function expectedOutput(window: ShiftWindow, target: number, now: Date): number {
  const total = workingMs(window, window.end);
  return total === 0 ? 0 : Math.floor((target * workingMs(window, now)) / total);
}

export function onBreak(window: ShiftWindow, now: Date): boolean {
  return Boolean(window.breakStart && window.breakEnd && window.breakStart <= now && now < window.breakEnd);
}
