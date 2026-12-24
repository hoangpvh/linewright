import "fake-indexeddb/auto";
import { afterEach } from "vitest";
import { receiveScans } from "@/server/services/scanning";
import { stationState } from "@/server/services/station-state";
import { TerminalEngine, type Transport } from "@/terminal/engine";
import type { WireResult, WireScan } from "@/terminal/protocol";
import { TerminalStore } from "@/terminal/store";
import type { TestStation, Workshop } from "./workshop";

export const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export const engines: TerminalEngine[] = [];
afterEach(() => {
  for (const engine of engines.splice(0)) engine.stop();
});

export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A network between one tablet and the real service that can lose, repeat and delay messages. */
export class Network implements Transport {
  down = false;
  loseRequest = 0;
  loseAnswer = 0;
  repeat = 0;
  delayMs = 0;
  delivered = 0;

  constructor(
    private readonly device: TestStation,
    private readonly random: () => number = Math.random,
  ) {}

  async send(scans: WireScan[]): Promise<WireResult> {
    await this.travel();
    if (this.random() < this.loseRequest) throw new Error("request lost");
    const deliver = () =>
      receiveScans(
        this.device.workspaceId,
        this.device.terminalId,
        scans.map((s) => ({ ...s, occurredAt: new Date(s.occurredAt) })),
      );
    const copies = this.random() < this.repeat ? [deliver(), deliver()] : [deliver()];
    const [answer] = await Promise.all(copies);
    this.delivered += 1;
    if (this.random() < this.loseAnswer) throw new Error("answer lost");
    await this.travel();
    return answer!;
  }

  async state() {
    await this.travel();
    return stationState(this.device.workspaceId, this.device.terminalId);
  }

  private async travel() {
    if (this.delayMs) await pause(this.random() * this.delayMs);
    if (this.down) throw new Error("no network");
  }
}

export async function tablet(
  shop: Workshop,
  code: "A1" | "A2" | "T1" | "T2",
  { random, patienceMs = 3000 }: { random?: () => number; patienceMs?: number } = {},
) {
  const device = await shop.pair(code);
  const network = new Network(device, random);
  const open = async () => {
    const engine = new TerminalEngine(await TerminalStore.open(device.terminalId), network, {
      patienceMs,
      heartbeatMs: 60_000,
      backoffMs: { first: 2, max: 20 },
    });
    engines.push(engine);
    await engine.start();
    await engine.setOperator({ id: shop.operatorId, name: "Operator", until: null });
    return engine;
  };
  return { device, network, open, engine: await open() };
}

export const drained = async (...all: TerminalEngine[]) => {
  for (let i = 0; i < 2000; i++) {
    if (all.every((e) => e.current().queued === 0)) return;
    await pause(5);
  }
  throw new Error(`Queues did not empty: ${all.map((e) => e.current().queued)}`);
};
