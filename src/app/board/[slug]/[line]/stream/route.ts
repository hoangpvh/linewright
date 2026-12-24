import { currentUser, findAccess } from "@/server/access";
import { lineByCode } from "@/server/office-board";
import { withinLimit } from "@/server/rate-limit";
import { boardStream } from "@/server/realtime";
import { keepDemoRunning } from "@/server/services/demo";

export async function GET(request: Request, { params }: RouteContext<"/board/[slug]/[line]/stream">) {
  const { slug, line } = await params;
  const user = await currentUser();
  const access = user && (await findAccess(user.id, slug));
  if (!access) return new Response(null, { status: 401 });
  if (!(await withinLimit("stream", user.id))) return new Response(null, { status: 429 });
  const lineId = await lineByCode(access, decodeURIComponent(line));
  if (!lineId) return new Response(null, { status: 404 });
  const { id, isDemo } = access.workspace;
  return boardStream(id, lineId, request.signal, async () => {
    if (!(await findAccess(user.id, slug))) return false;
    if (isDemo) keepDemoRunning(id, lineId);
    return true;
  });
}
