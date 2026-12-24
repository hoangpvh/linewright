import { currentUser, findAccess } from "@/server/access";
import { lineByCode } from "@/server/office-board";
import { withinLimit } from "@/server/rate-limit";
import { watchLine } from "@/server/watch-line";

export const maxDuration = 300;

export async function GET(request: Request, { params }: RouteContext<"/board/[slug]/[line]/stream">) {
  const { slug, line } = await params;
  const user = await currentUser();
  const access = user && (await findAccess(user.id, slug));
  if (!access) return new Response(null, { status: 401 });
  if (!(await withinLimit("stream", user.id))) return new Response(null, { status: 429 });
  const lineId = await lineByCode(access, decodeURIComponent(line));
  if (!lineId) return new Response(null, { status: 404 });
  const { id: workspaceId, isDemo } = access.workspace;
  return watchLine({ workspaceId, lineId, isDemo }, user.id, request.signal, async () =>
    Boolean(await findAccess(user.id, slug)),
  );
}
