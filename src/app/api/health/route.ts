import { env } from "@/server/env";

export const dynamic = "force-dynamic";

/** Says that this process answers. The host restarts it if not. It stays green while the database is away. */
export function GET(): Response {
  return Response.json(
    { ok: true, release: env().APP_RELEASE },
    { headers: { "cache-control": "no-store" } },
  );
}
