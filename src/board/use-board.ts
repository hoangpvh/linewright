"use client";

import { useEffect, useState } from "react";
import type { BoardSnapshot } from "@/domain/board";

const SILENCE_MS = 50_000;
const RETRY_MS = 4000;
const TICK_MS = 5000;

export type LiveBoard = {
  board: BoardSnapshot;
  /** The time on the server, carried on by this device's clock. */
  now: number;
  live: boolean;
  gone: boolean;
};

/** Follows a line. A wall screen runs for months, so a silent connection is replaced instead of trusted. */
export function useBoard(initial: BoardSnapshot, source: string): LiveBoard {
  const [board, setBoard] = useState(initial);
  const [clock, setClock] = useState({ offset: 0, now: initial.at });
  const [live, setLive] = useState(true);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    let events: EventSource | null = null;
    let silence: ReturnType<typeof setTimeout>;
    let retry: ReturnType<typeof setTimeout>;
    let closed = false;

    const alive = () => {
      setLive(true);
      clearTimeout(silence);
      silence = setTimeout(reopen, SILENCE_MS);
    };
    const open = () => {
      events?.close();
      events = new EventSource(source);
      events.addEventListener("ping", alive);
      events.addEventListener("message", ({ data }) => {
        const next = JSON.parse(data) as BoardSnapshot;
        const offset = next.at - Date.now();
        setBoard(next);
        setClock({ offset, now: next.at });
        alive();
      });
      events.addEventListener("error", reopen);
    };
    const reopen = () => {
      events?.close();
      clearTimeout(silence);
      clearTimeout(retry);
      if (closed) return;
      setLive(false);
      retry = setTimeout(async () => {
        if (await wasRefused(source)) setGone(true);
        else if (!closed) open();
      }, RETRY_MS);
    };
    open();
    return () => {
      closed = true;
      events?.close();
      clearTimeout(silence);
      clearTimeout(retry);
    };
  }, [source]);

  useEffect(() => {
    const timer = setInterval(
      () => setClock(({ offset }) => ({ offset, now: Date.now() + offset })),
      TICK_MS,
    );
    return () => clearInterval(timer);
  }, []);

  return { board, now: clock.now, live, gone };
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
