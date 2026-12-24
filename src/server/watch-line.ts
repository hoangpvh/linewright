import "server-only";
import { after } from "next/server";
import { env } from "./env";
import { mayStreamLive } from "./rate-limit";
import { boardStream } from "./realtime";
import { advanceDemo, runDemo } from "./services/demo";

type Line = { workspaceId: string; lineId: string; isDemo: boolean };

/** Answers a board. A demo line works for as long as the board is open. */
export async function watchLine(
  { workspaceId, lineId, isDemo }: Line,
  viewer: string,
  signal: AbortSignal,
  mayWatch: () => Promise<boolean>,
): Promise<Response> {
  const live = await mayStreamLive(viewer);
  const closed = new AbortController();
  if (isDemo) {
    const working = live ? runDemo(workspaceId, lineId, closed.signal) : advanceDemo(workspaceId, lineId);
    after(() => working);
  }
  if (!live) after(mayWatch);
  return boardStream(workspaceId, lineId, signal, {
    mayWatch,
    seconds: live ? env().STREAM_SECONDS : 0,
    onEnd: () => closed.abort(),
  });
}
