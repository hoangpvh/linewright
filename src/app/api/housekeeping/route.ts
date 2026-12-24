import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { log } from "@/server/log";
import { purgeExpired } from "@/server/services/housekeeping";

export const dynamic = "force-dynamic";

/** Called once a day by the scheduler of the host. */
export async function GET(request: Request): Promise<Response> {
  if (!isScheduler(request.headers.get("authorization"))) return new Response(null, { status: 401 });
  try {
    return Response.json({ demoWorkshops: await purgeExpired() });
  } catch (error) {
    log.error("housekeeping.failed", error);
    return new Response(null, { status: 500 });
  }
}

function isScheduler(authorization: string | null): boolean {
  const { CRON_SECRET } = env();
  if (!CRON_SECRET || !authorization) return false;
  const [given, expected] = [Buffer.from(authorization), Buffer.from(`Bearer ${CRON_SECRET}`)];
  return given.length === expected.length && timingSafeEqual(given, expected);
}
