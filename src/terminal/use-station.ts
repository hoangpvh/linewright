"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { classify, normalizeCode } from "@/domain/codes";
import type { Snapshot } from "./engine";
import { advance, type Effect, type Flow, findOrder, IDLE, type Input, judgesHere } from "./flow";
import { play } from "./sound";
import type { LogEntry } from "./store";
import type { Terminal } from "./use-terminal";
import { onceAnswered, SIGNAL, type Verdict, verdictOf } from "./verdict";
import { WedgeReader } from "./wedge";

const SHOW_CHECKING_AFTER_MS = 200;
const SHOW_STOP_FOR_MS = 1200;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Connects every kind of input to the engine and turns each answer into one verdict on the screen. */
export function useStation(
  { engine, transport }: Terminal,
  snapshot: Snapshot,
  muted: boolean,
  onScanned: () => void,
) {
  const [flow, setFlow] = useState<Flow>(IDLE);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const flowNow = useRef(flow);
  const previous = useRef<Promise<void>>(Promise.resolve());

  const show = (next: Verdict) => {
    setVerdict(next);
    const signal = SIGNAL[next.kind];
    if (signal) play(signal, muted);
  };
  const go = (next: Flow) => {
    flowNow.current = next;
    setFlow(next);
  };
  const refuse = (code: string, refusal: Extract<Verdict, { kind: "stop" }>["refusal"]) =>
    show({ kind: "stop", code, refusal });

  const submit = async (effect: Extract<Effect, { do: "submit" }>) => {
    const checking = setTimeout(
      () => setVerdict({ kind: "checking", code: effect.code }),
      SHOW_CHECKING_AFTER_MS,
    );
    const result = await engine.submit(effect).finally(() => clearTimeout(checking));
    const next = verdictOf(effect.code, result);
    show(next);
    if (next.kind === "stop") await pause(SHOW_STOP_FOR_MS);
  };

  const signIn = async (badge: string) => {
    const operator = snapshot.state?.operators.find((o) => o.badge === badge);
    if (!operator) return refuse("", { reason: "unknown_operator", detail: {} });
    await engine.signIn(operator);
    setVerdict(null);
    play("note", muted);
  };

  const look = async (serial: string) => {
    if (!engine.current().operator) {
      go(IDLE);
      return refuse(serial, { reason: "no_operator", detail: {} });
    }
    setVerdict(null);
    play("note", muted);
    const refusal = await transport.peek(serial);
    const stillOpen = flowNow.current.at === "judging" && flowNow.current.serial === serial;
    if (!refusal || !stillOpen) return;
    go(IDLE);
    refuse(serial, refusal);
  };

  const run = async (effect: Effect) => {
    switch (effect.do) {
      case "submit":
        return submit(effect);
      case "sign_in":
        return signIn(effect.badge);
      case "peek":
        return look(effect.serial);
      case "refuse":
        return refuse(effect.code, { reason: effect.reason, detail: {} });
      case "nothing":
        setVerdict(null);
    }
  };

  /** One input at a time: a refusal stays visible for a moment even if the operator already scanned on. */
  const give = (input: Input) => {
    previous.current = previous.current.then(async () => {
      const { state, runningOrder } = engine.current();
      const judges = judgesHere(findOrder(state, runningOrder));
      const { flow: next, effect } = advance(flowNow.current, input, judges);
      go(next);
      await run(effect);
    });
    return previous.current;
  };
  const scan = (text: string) => {
    onScanned();
    return give(classify(normalizeCode(text)));
  };

  const showAnswer = useEffectEvent((shown: Verdict | null, log: LogEntry[]) => {
    const next = onceAnswered(shown, log);
    if (next === shown) return;
    if (next) show(next);
    else setVerdict(null);
  });
  useEffect(() => showAnswer(verdict, snapshot.recent), [verdict, snapshot.recent]);

  const fromScanner = useEffectEvent(scan);
  useEffect(() => {
    const reader = new WedgeReader();
    const press = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || isTyping(event.target)) return;
      const { scanned, partOfScan } = reader.press(event);
      if (partOfScan) event.preventDefault();
      if (scanned) void fromScanner(scanned);
    };
    window.addEventListener("keydown", press, { capture: true });
    return () => window.removeEventListener("keydown", press, { capture: true });
  }, []);

  return { flow, verdict, scan, give };
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLInputElement || target instanceof HTMLSelectElement;
}
