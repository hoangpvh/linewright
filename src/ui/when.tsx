import { useFormatter } from "next-intl";

const STYLES = {
  full: {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  },
  short: { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  seconds: {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  },
  clock: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  day: { day: "numeric", month: "short", year: "numeric" },
} as const;

export type TimeStyle = keyof typeof STYLES;
export type Formatter = ReturnType<typeof useFormatter>;

/** A moment on the workshop's clock, not on the reader's. */
export function timeText(
  format: Formatter,
  timeZone: string,
  at: string | Date | number,
  style: TimeStyle = "short",
): string {
  return format.dateTime(new Date(at), { ...STYLES[style], timeZone });
}

export function useTime(timeZone: string) {
  const format = useFormatter();
  return (at: string | Date | number, style?: TimeStyle) => timeText(format, timeZone, at, style);
}

export function When({ at, zone, style }: { at: string | Date | number; zone: string; style?: TimeStyle }) {
  const time = useTime(zone);
  return <time dateTime={new Date(at).toISOString()}>{time(at, style)}</time>;
}

/** A plain calendar day such as a due date. It has no time zone. */
export function Day({ day }: { day: string }) {
  const format = useFormatter();
  return (
    <time dateTime={day}>
      {format.dateTime(new Date(`${day}T00:00:00Z`), { ...STYLES.day, timeZone: "UTC" })}
    </time>
  );
}
