import { currentUser } from "@/server/access";
import { withinLimit } from "@/server/rate-limit";
import { exportAccount } from "@/server/services/export";

export async function GET() {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  if (!(await withinLimit("export", user.id))) return new Response(null, { status: 429 });
  return new Response(JSON.stringify(await exportAccount(user.id), null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="linewright-account.json"',
      "cache-control": "no-store",
    },
  });
}
