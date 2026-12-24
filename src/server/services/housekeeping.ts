import "server-only";
import { sql } from "drizzle-orm";
import { db } from "../db/client";
import { log } from "../log";

const EVERY_MS = 6 * 3_600_000;

/** Deletes expired demo workshops, sessions and codes. Safe to run on several instances at once. */
export async function purgeExpired(): Promise<number> {
  const removed = await db().transaction(async (tx) => {
    const lock = await tx.execute<{ held: boolean }>(sql`select pg_try_advisory_xact_lock(727002) as held`);
    if (!lock.rows[0]?.held) return 0;
    const result = await tx.execute<{ removed: number }>(sql`select app.purge_expired() as removed`);
    return Number(result.rows[0]?.removed ?? 0);
  });
  if (removed) log.info("housekeeping.purged", { demoWorkshops: removed });
  return removed;
}

export function startHousekeeping(): void {
  const run = () => purgeExpired().catch((error) => log.error("housekeeping.failed", error));
  setTimeout(run, 30_000).unref();
  setInterval(run, EVERY_MS).unref();
}
