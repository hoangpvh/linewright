import type { BoardSnapshot } from "@/domain/board";

export type Feed = "live" | "periodic" | "lost";

export const SILENCE_MS = 50_000;
export const RETRY_MS = 4000;
export const LATER_MS = 30_000;

type Listener = {
  picture: (board: BoardSnapshot) => void;
  feed: (feed: Feed) => void;
  gone: () => void;
};

/**
 * Follows a line while it is awake. A wall screen runs for months, so a silent connection is replaced instead of
 * trusted. The server ends every stream after a while: it says "renew" first, and the next stream takes over before
 * the old one closes. With "later" the server gives a single picture and wants to be asked again.
 */
export function followBoard(source: string, on: Listener): { wake: () => void; rest: () => void } {
  let current: EventSource | null = null;
  let next: EventSource | null = null;
  let timer: ReturnType<typeof setTimeout>;
  let resting = true;

  const closeAll = () => {
    clearTimeout(timer);
    current?.close();
    next?.close();
    current = null;
    next = null;
  };
  const after = (ms: number, then: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(then, ms);
  };

  const open = () => {
    const events = new EventSource(source);
    next?.close();
    next = events;
    const takeOver = () => {
      if (next === events) {
        current?.close();
        current = events;
        next = null;
      }
      after(SILENCE_MS, lost);
    };
    events.addEventListener("message", ({ data }) => {
      takeOver();
      on.picture(JSON.parse(data) as BoardSnapshot);
      on.feed("live");
    });
    events.addEventListener("ping", takeOver);
    events.addEventListener("renew", open);
    events.addEventListener("later", ({ data }) => {
      closeAll();
      on.picture(JSON.parse(data) as BoardSnapshot);
      on.feed("periodic");
      after(LATER_MS, open);
    });
    events.addEventListener("error", () => {
      if (events === current || !current) return lost();
      events.close();
      next = null;
    });
  };

  const lost = () => {
    closeAll();
    on.feed("lost");
    after(RETRY_MS, async () => {
      const refused = await wasRefused(source);
      if (resting) return;
      if (refused) on.gone();
      else open();
    });
  };

  return {
    wake: () => {
      if (!resting) return;
      resting = false;
      open();
    },
    rest: () => {
      resting = true;
      closeAll();
    },
  };
}

/** An event source does not tell why it failed. A plain request does. */
async function wasRefused(source: string): Promise<boolean> {
  const request = new AbortController();
  try {
    const { status } = await fetch(source, { signal: request.signal, cache: "no-store" });
    return status === 401 || status === 404;
  } catch {
    return false;
  } finally {
    request.abort();
  }
}
