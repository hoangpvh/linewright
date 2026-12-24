import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Feed, followBoard, LATER_MS, RETRY_MS, SILENCE_MS } from "@/board/follow";
import type { BoardSnapshot } from "@/domain/board";

class FakeEvents extends EventTarget {
  static all: FakeEvents[] = [];
  static open = () => FakeEvents.all.filter(({ closed }) => !closed);
  closed = false;
  constructor(readonly url: string) {
    super();
    FakeEvents.all.push(this);
  }
  close() {
    this.closed = true;
  }
  say(type: string, output = 0) {
    this.dispatchEvent(new MessageEvent(type, { data: JSON.stringify({ output }) }));
  }
}

let outputs: number[];
let feeds: Feed[];
let gone: boolean;
let status: number;

const follow = () =>
  followBoard("/stream", {
    picture: (board: BoardSnapshot) => outputs.push(board.output),
    feed: (feed) => feeds.push(feed),
    gone: () => {
      gone = true;
    },
  });

beforeEach(() => {
  vi.useFakeTimers();
  FakeEvents.all = [];
  [outputs, feeds, gone, status] = [[], [], false, 200];
  vi.stubGlobal("EventSource", FakeEvents);
  vi.stubGlobal("fetch", async () => ({ status }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("following a board", () => {
  it("changes to the next stream without showing a gap", () => {
    follow().wake();
    const [first] = FakeEvents.all;
    first!.say("message", 1);
    first!.say("renew");
    expect(FakeEvents.open()).toHaveLength(2);
    first!.say("message", 2);
    const second = FakeEvents.all[1]!;
    second.say("message", 3);
    expect(FakeEvents.open()).toEqual([second]);
    expect(outputs).toEqual([1, 2, 3]);
    expect(new Set(feeds)).toEqual(new Set(["live"]));
  });

  it("keeps the old stream while the next one fails, and connects again when it ends", async () => {
    follow().wake();
    const [first] = FakeEvents.all;
    first!.say("message", 1);
    first!.say("renew");
    FakeEvents.all[1]!.say("error");
    expect(feeds.at(-1)).toBe("live");
    first!.say("error");
    expect(feeds.at(-1)).toBe("lost");
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    FakeEvents.open()[0]!.say("message", 2);
    expect(feeds.at(-1)).toBe("live");
  });

  it("replaces a connection that went silent", async () => {
    follow().wake();
    FakeEvents.all[0]!.say("message");
    await vi.advanceTimersByTimeAsync(SILENCE_MS - 1);
    FakeEvents.all[0]!.say("ping");
    await vi.advanceTimersByTimeAsync(SILENCE_MS - 1);
    expect(feeds.at(-1)).toBe("live");
    await vi.advanceTimersByTimeAsync(1);
    expect(feeds.at(-1)).toBe("lost");
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(FakeEvents.open()).toHaveLength(1);
  });

  it("asks again after a while when the server gives one picture at a time", async () => {
    follow().wake();
    FakeEvents.all[0]!.say("later", 5);
    expect([outputs, feeds]).toEqual([[5], ["periodic"]]);
    expect(FakeEvents.open()).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(LATER_MS);
    expect(FakeEvents.open()).toHaveLength(1);
  });

  it("uses no connection while nobody can see the page", async () => {
    const line = follow();
    line.wake();
    FakeEvents.all[0]!.say("message", 1);
    line.rest();
    await vi.advanceTimersByTimeAsync(SILENCE_MS * 3);
    expect(FakeEvents.open()).toHaveLength(0);
    expect(feeds).toEqual(["live"]);
    line.wake();
    expect(FakeEvents.open()).toHaveLength(1);
  });

  it("stops for good when the server refuses", async () => {
    follow().wake();
    status = 401;
    FakeEvents.all[0]!.say("error");
    await vi.advanceTimersByTimeAsync(RETRY_MS);
    expect(gone).toBe(true);
    expect(FakeEvents.open()).toHaveLength(0);
  });
});
