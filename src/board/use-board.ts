"use client";

import { useEffect, useState } from "react";
import type { BoardSnapshot } from "@/domain/board";
import { type Feed, followBoard } from "./follow";

const TICK_MS = 5000;

export type LiveBoard = {
  board: BoardSnapshot;
  /** The time on the server, carried on by this device's clock. */
  now: number;
  feed: Feed;
  gone: boolean;
};

/** Follows a line while the page can be seen. */
export function useBoard(initial: BoardSnapshot, source: string): LiveBoard {
  const [board, setBoard] = useState(initial);
  const [clock, setClock] = useState({ offset: 0, now: initial.at });
  const [feed, setFeed] = useState<Feed>("live");
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const line = followBoard(source, {
      picture: (next) => {
        setBoard(next);
        setClock({ offset: next.at - Date.now(), now: next.at });
      },
      feed: setFeed,
      gone: () => setGone(true),
    });
    const update = () => (document.hidden ? line.rest() : line.wake());
    update();
    document.addEventListener("visibilitychange", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      line.rest();
    };
  }, [source]);

  useEffect(() => {
    const timer = setInterval(
      () => setClock(({ offset }) => ({ offset, now: Date.now() + offset })),
      TICK_MS,
    );
    return () => clearInterval(timer);
  }, []);

  return { board, now: clock.now, feed, gone };
}
