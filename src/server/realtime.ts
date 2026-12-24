import "server-only";
import { Client } from "pg";
import type { BoardSnapshot } from "@/domain/board";
import { env } from "./env";
import { log } from "./log";
import { boardSnapshot } from "./services/board";

type Viewer = (snapshot: BoardSnapshot) => void;
type Topic = {
  workspaceId: string;
  lineId: string;
  viewers: Set<Viewer>;
  timer: NodeJS.Timeout | null;
  busy: boolean;
  again: boolean;
};

const SETTLE_MS = 150;
const REFRESH_MS = 30_000;

/**
 * One database listener for the whole process, however many boards are open. A change recomputes the line once and
 * sends the same picture to every viewer. The listener is released with the last viewer, because a host may suspend
 * a process that answers nobody.
 */
class LineFeed {
  private readonly topics = new Map<string, Topic>();
  private client: Client | null = null;
  private connecting = false;
  private failures = 0;
  private refresher: NodeJS.Timeout | null = null;

  watch(workspaceId: string, lineId: string, viewer: Viewer): () => void {
    const key = `${workspaceId}/${lineId}`;
    const topic = this.topics.get(key) ?? {
      workspaceId,
      lineId,
      viewers: new Set(),
      timer: null,
      busy: false,
      again: false,
    };
    this.topics.set(key, topic);
    topic.viewers.add(viewer);
    void this.connect();
    this.refresher ??= setInterval(() => this.changedAll(), REFRESH_MS);
    return () => {
      topic.viewers.delete(viewer);
      if (!topic.viewers.size) {
        if (topic.timer) clearTimeout(topic.timer);
        this.topics.delete(key);
      }
      this.releaseIfUnwatched();
    };
  }

  private changedAll(): void {
    for (const key of this.topics.keys()) this.changed(key);
  }

  private changed(key: string): void {
    const topic = this.topics.get(key);
    if (!topic || topic.timer) return;
    topic.timer = setTimeout(() => {
      topic.timer = null;
      void this.recompute(topic);
    }, SETTLE_MS);
  }

  private async recompute(topic: Topic): Promise<void> {
    if (topic.busy) {
      topic.again = true;
      return;
    }
    topic.busy = true;
    try {
      const snapshot = await boardSnapshot(topic.workspaceId, topic.lineId);
      if (snapshot) for (const viewer of topic.viewers) viewer(snapshot);
    } catch (error) {
      log.error("board.recompute", error, { line: topic.lineId });
    } finally {
      topic.busy = false;
      if (topic.again) {
        topic.again = false;
        void this.recompute(topic);
      }
    }
  }

  private async connect(): Promise<void> {
    if (this.client || this.connecting) return;
    this.connecting = true;
    const client = new Client({ connectionString: env().DATABASE_URL, keepAlive: true });
    const lost = () => {
      if (this.client !== client) return;
      this.client = null;
      this.retry();
    };
    client.on("error", lost);
    client.on("end", lost);
    client.on("notification", ({ payload }) => payload && this.changed(payload));
    try {
      await client.connect();
      await client.query("listen line_changed");
      this.client = client;
      this.failures = 0;
      this.changedAll();
      this.releaseIfUnwatched();
    } catch (error) {
      log.error("board.listen", error);
      client.end().catch(() => {});
      this.retry();
    } finally {
      this.connecting = false;
    }
  }

  private retry(): void {
    if (!this.topics.size) return;
    this.failures += 1;
    setTimeout(() => void this.connect(), Math.min(15_000, 500 * 2 ** this.failures));
  }

  private releaseIfUnwatched(): void {
    if (this.topics.size) return;
    if (this.refresher) clearInterval(this.refresher);
    this.refresher = null;
    const client = this.client;
    this.client = null;
    client?.end().catch(() => {});
  }
}

const shared = globalThis as unknown as { linewrightFeed?: LineFeed };
shared.linewrightFeed ??= new LineFeed();
export const lineFeed: LineFeed = shared.linewrightFeed;

const PING_MS = 20_000;
const OVERLAP_MS = 10_000;

type Viewing = {
  /** Asked again and again. The first "no" ends the stream. */
  mayWatch: () => Promise<boolean>;
  /** When it is over, the viewer opens the next stream before this one ends. Zero sends one picture and ends. */
  seconds: number;
  onEnd?: () => void;
};

/** Server-sent events for one viewer. */
export async function boardStream(
  workspaceId: string,
  lineId: string,
  signal: AbortSignal,
  { mayWatch, seconds, onEnd }: Viewing,
): Promise<Response> {
  const first = await boardSnapshot(workspaceId, lineId);
  if (!first) {
    onEnd?.();
    return new Response(null, { status: 404 });
  }
  const encoder = new TextEncoder();
  let stop = () => {};
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => controller.enqueue(encoder.encode(text));
      const show = (snapshot: BoardSnapshot) => send(`data: ${JSON.stringify(snapshot)}\n\n`);
      const timers: NodeJS.Timeout[] = [];
      let unwatch = () => {};
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        unwatch();
        for (const timer of timers) clearTimeout(timer);
        try {
          controller.close();
        } catch {}
        onEnd?.();
      };
      stop = finish;
      if (!seconds) {
        send(`event: later\ndata: ${JSON.stringify(first)}\n\n`);
        finish();
        return;
      }
      show(first);
      const checkAccess = async () => {
        const allowed = await mayWatch().catch((error) => {
          log.error("board.access", error, { line: lineId });
          return true;
        });
        if (!allowed) finish();
      };
      unwatch = lineFeed.watch(workspaceId, lineId, show);
      timers.push(
        setInterval(() => {
          send("event: ping\ndata: 1\n\n");
          void checkAccess();
        }, PING_MS),
        setTimeout(() => send("event: renew\ndata: 1\n\n"), seconds * 1000),
        setTimeout(finish, seconds * 1000 + OVERLAP_MS),
      );
      void checkAccess();
      signal.addEventListener("abort", finish, { once: true });
    },
    cancel() {
      stop();
    },
  });
  return new Response(body, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
}
