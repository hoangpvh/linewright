import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./db/client";
import { env } from "./env";
import { type ErrorKey, Refusal } from "./errors";

const LIMITS = {
  demo: { max: 10, seconds: 3600 },
  pair: { max: 10, seconds: 600 },
  invite: { max: 20, seconds: 600 },
  scan: { max: 600, seconds: 60 },
  terminalRead: { max: 240, seconds: 60 },
  stream: { max: 60, seconds: 60 },
  export: { max: 10, seconds: 3600 },
  workspace: { max: 10, seconds: 86_400 },
} as const;

export type LimitName = keyof typeof LIMITS;

/** Fixed window, counted in PostgreSQL so that it survives restarts and holds across instances. */
export async function withinLimit(name: LimitName, subject: string): Promise<boolean> {
  const { max, seconds } = LIMITS[name];
  const result = await db().execute(sql`
    insert into rate_limit as r (key, window_start, hits) values (${`${name}:${subject}`}, now(), 1)
    on conflict (key) do update set
      hits = case when r.window_start < now() - make_interval(secs => ${seconds}) then 1 else r.hits + 1 end,
      window_start = case when r.window_start < now() - make_interval(secs => ${seconds}) then now() else r.window_start end
    returning hits`);
  return Number(result.rows[0]?.hits) <= max;
}

export async function enforceLimit(
  name: LimitName,
  subject: string,
  refusal: ErrorKey = "too_many_requests",
): Promise<void> {
  if (!(await withinLimit(name, subject))) throw new Refusal(refusal);
}

export function clientIp(headers: Headers): string {
  const trusted = env().CLIENT_IP_HEADER;
  const value = trusted ? headers.get(trusted) : headers.get("x-forwarded-for")?.split(",").at(-1);
  return value?.trim() || "unknown";
}
