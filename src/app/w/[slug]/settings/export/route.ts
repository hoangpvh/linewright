import { currentUser, findAccess, inAccess, may } from "@/server/access";
import { actorOf } from "@/server/actions";
import { record } from "@/server/audit";
import { withinLimit } from "@/server/rate-limit";
import { exportWorkspace } from "@/server/services/export";

export async function GET(_request: Request, { params }: RouteContext<"/w/[slug]/settings/export">) {
  const { slug } = await params;
  const user = await currentUser();
  const access = user && (await findAccess(user.id, slug));
  if (!access || !may(access.member.role, "workspace.manage")) return new Response(null, { status: 404 });
  if (!(await withinLimit("export", user.id))) return new Response(null, { status: 429 });
  await inAccess(access, (tx) => record(tx, actorOf(access), "workspace.export", access.workspace.name));
  return new Response(exportWorkspace(access.workspace.id), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${slug}.json"`,
      "cache-control": "no-store",
    },
  });
}
