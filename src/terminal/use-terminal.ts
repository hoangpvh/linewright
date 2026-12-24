"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { reportError } from "@/monitoring/report";
import { type Snapshot, TerminalEngine } from "./engine";
import { HttpTransport } from "./http";
import { TerminalStore } from "./store";

export type Terminal = { engine: TerminalEngine; transport: HttpTransport };

const NOTHING = () => () => {};
const NO_SNAPSHOT = () => null;

/** Two tabs of the same station share one queue. The lock keeps them from sending it at the same time. */
function lockFor(terminalId: string) {
  return <T>(work: () => Promise<T>): Promise<T> =>
    navigator.locks ? (navigator.locks.request(`terminal-${terminalId}`, work) as Promise<T>) : work();
}

export function useTerminal(terminalId: string): { terminal: Terminal | null; snapshot: Snapshot | null } {
  const [terminal, setTerminal] = useState<Terminal | null>(null);

  useEffect(() => {
    let closed = false;
    let store: TerminalStore | null = null;
    let engine: TerminalEngine | null = null;
    const transport = new HttpTransport(terminalId);
    const open = async () => {
      store = await TerminalStore.open(terminalId);
      if (closed) return store.close();
      engine = new TerminalEngine(store, transport, { lock: lockFor(terminalId) });
      setTerminal({ engine, transport });
      await engine.start();
    };
    open().catch(reportError);
    void navigator.storage?.persist?.();
    const back = () => void engine?.retryNow();
    window.addEventListener("online", back);
    return () => {
      closed = true;
      window.removeEventListener("online", back);
      engine?.stop();
      setTerminal(null);
    };
  }, [terminalId]);

  const snapshot = useSyncExternalStore(
    terminal?.engine.subscribe ?? NOTHING,
    terminal?.engine.current ?? NO_SNAPSHOT,
    NO_SNAPSHOT,
  );
  return { terminal, snapshot };
}

/** A tablet on a bench must not fall asleep between two units. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const hold = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock?.request("screen").then(
        (granted) => {
          lock = granted;
        },
        () => {},
      );
    };
    hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      document.removeEventListener("visibilitychange", hold);
      void lock?.release();
    };
  }, []);
}

/** Resolves to true once the page and everything it loads can be opened again without a network. */
export function useOfflinePage(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !navigator.serviceWorker) return;
    const listen = ({ data }: MessageEvent) => data === "kept" && setReady(true);
    navigator.serviceWorker.addEventListener("message", listen);
    const keep = async () => {
      await navigator.serviceWorker.register("/sw.js", { scope: "/t/" });
      await import("./camera");
      await fetch("/wasm/zxing_reader.wasm");
      const registration = await navigator.serviceWorker.getRegistration("/t/");
      const worker = registration?.active ?? (await activated(registration));
      const loaded = performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => name.startsWith(`${location.origin}/_next/static/`) || name.includes("/wasm/"));
      worker?.postMessage({ keep: [location.href, ...new Set(loaded)] });
    };
    keep().catch(reportError);
    return () => navigator.serviceWorker.removeEventListener("message", listen);
  }, []);
  return ready;
}

function activated(registration: ServiceWorkerRegistration | undefined): Promise<ServiceWorker | null> {
  const worker = registration?.installing ?? registration?.waiting;
  if (!worker) return Promise.resolve(null);
  return new Promise((resolve) => {
    worker.addEventListener("statechange", () => worker.state === "activated" && resolve(worker));
  });
}
