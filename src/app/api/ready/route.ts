import { sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { env } from "@/server/env";
import { log } from "@/server/log";

export const dynamic = "force-dynamic";

/** Says that the whole service works, database included. For uptime monitoring and for the check after a deploy. */
export async function GET(): Promise<Response> {
  const headers = { "cache-control": "no-store" };
  const release = env().APP_RELEASE;
  try {
    await db().execute(sql`select 1 from workspace limit 1`);
    return Response.json({ ok: true, release }, { headers });
  } catch (error) {
    log.error("ready.failed", error);
    return Response.json({ ok: false, release }, { status: 503, headers });
  }
}
