import { parseSerial } from "@/domain/codes";
import type { LocalReason, ScanType, StationState, WireResult, WireScan } from "./protocol";
import { asQueued, type LogEntry, type Operator, type QueuedScan, type TerminalStore } from "./store";

export interface Transport {
  send(scans: WireScan[]): Promise<WireResult>;
  state(): Promise<StationState>;
}

/** The server understood the request and refused this device. Retrying cannot help. */
export class DeviceRevoked extends Error {}

export type Snapshot = {
  ready: boolean;
  online: boolean;
  revoked: boolean;
  queued: number;
  state: StationState | null;
  /** The order started here last, even if the server has not heard of it yet. */
  runningOrder: string | null;
  operator: Operator | null;
  recent: LogEntry[];
  attention: LogEntry[];
};

export type Submission = { type: ScanType; code: string; defectCode?: string };
export type LocalRefusal = {
  id: null;
  outcome: "refused_here";
  reason: LocalReason;
  detail: Record<string, string>;
};
export type SubmitResult = LogEntry | LocalRefusal;

export type EngineOptions = {
  patienceMs?: number;
  heartbeatMs?: number;
  backoffMs?: { first: number; max: number };
  lock?: <T>(work: () => Promise<T>) => Promise<T>;
  now?: () => number;
};

const BATCH = 50;

/**
 * Scans go to local storage first and to the server second, always in that order and always through the same path,
 * online or not. Delivery is repeated until answered; the server applies each scan once.
 */
export class TerminalEngine {
  private snapshot: Snapshot = {
    ready: false,
    online: true,
    revoked: false,
    queued: 0,
    state: null,
    runningOrder: null,
    operator: null,
    recent: [],
    attention: [],
  };
  private readonly listeners = new Set<() => void>();
  private readonly waiting = new Map<string, (entry: LogEntry | null) => void>();
  private sending: Promise<void> | null = null;
  private sendAgain = false;
  private refreshing: Promise<void> | null = null;
  private refreshAgain = false;
  private failures = 0;
  private clockOffset = 0;
  private queuedOrder: string | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private readonly options: Required<EngineOptions>;

  constructor(
    private readonly store: TerminalStore,
    private readonly transport: Transport,
    options: EngineOptions = {},
  ) {
    this.options = {
      patienceMs: 2500,
      heartbeatMs: 20_000,
      backoffMs: { first: 1000, max: 15_000 },
      lock: (work) => work(),
      now: Date.now,
      ...options,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  current = (): Snapshot => this.snapshot;

  async start(): Promise<void> {
    const [state, operator] = await Promise.all([this.store.state(), this.store.operator()]);
    this.publish({ state, operator });
    await this.publishStored();
    await this.refresh();
    this.publish({ ready: true });
    void this.flush();
    if (!this.stopped) this.heartbeat = setInterval(() => void this.beat(), this.options.heartbeatMs);
  }

  stop(): void {
    this.stopped = true;
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.retryTimer) clearTimeout(this.retryTimer);
  }

  /** Signs in for the rest of the running shift. */
  async signIn({ id, name }: { id: string; name: string }): Promise<void> {
    const end = this.snapshot.state?.shiftEndsAt;
    await this.setOperator({ id, name, until: end ? Date.parse(end) : null });
  }

  async setOperator(operator: Operator | null): Promise<void> {
    await this.store.saveOperator(operator);
    this.publish({ operator });
  }

  async acknowledge(id: string): Promise<void> {
    await this.store.acknowledge(id);
    await this.publishStored();
  }

  /** Resolves with the server's answer, or with the saved scan when the network does not answer in time. */
  async submit({ type, code, defectCode }: Submission): Promise<SubmitResult> {
    await this.signOutAfterShift();
    const refusal = await this.refuseHere(type, code);
    if (refusal) return refusal;
    const id = crypto.randomUUID();
    const queued = await this.store.append({
      id,
      type,
      code,
      defectCode: defectCode ?? null,
      operatorId: this.snapshot.operator?.id ?? null,
      occurredAt: this.options.now() + this.clockOffset,
      unattended: !this.snapshot.online,
    });
    const answered = new Promise<LogEntry | null>((resolve) => this.waiting.set(id, resolve));
    const waitsForAnswer = !queued.unattended;
    await this.publishStored();
    void this.flush();
    const answer = waitsForAnswer ? await Promise.race([answered, pause(this.options.patienceMs)]) : null;
    this.waiting.delete(id);
    if (answer) return answer;
    return (waitsForAnswer && (await this.store.leave(id))) || asQueued(queued);
  }

  /** Called when the browser reports a network, and by the "send now" button. */
  async retryNow(): Promise<void> {
    this.failures = 0;
    await Promise.all([this.flush(), this.refresh()]);
  }

  flush(): Promise<void> {
    if (this.sending) {
      this.sendAgain = true;
      return this.sending;
    }
    this.sending = this.options
      .lock(() => this.drain())
      .finally(() => {
        this.sending = null;
        if (this.sendAgain && !this.stopped) {
          this.sendAgain = false;
          void this.flush();
        }
      });
    return this.sending;
  }

  private async drain(): Promise<void> {
    let sentAny = false;
    while (!this.stopped && !this.snapshot.revoked) {
      const batch = await this.store.queue(BATCH);
      if (!batch.length) break;
      try {
        const result = await this.transport.send(batch.map(toWire));
        this.failures = 0;
        this.publish({ online: true });
        const settled = await this.store.settle(result.answers);
        await this.noteStartedOrder(settled);
        for (const entry of settled) this.waiting.get(entry.id)?.(entry);
        if (result.expectedSeq !== null) await this.store.renumber(result.expectedSeq);
        sentAny = true;
        await this.publishStored();
      } catch (error) {
        await this.failed(error);
        return;
      }
    }
    if (sentAny) void this.refresh();
  }

  private async noteStartedOrder(settled: LogEntry[]): Promise<void> {
    const started = settled.findLast((e) => e.type === "start_order" && e.outcome === "accepted");
    if (!started || !this.snapshot.state) return;
    const state = { ...this.snapshot.state, currentOrder: started.code };
    await this.store.saveState(state);
    this.publish({ state });
  }

  private async failed(error: unknown): Promise<void> {
    if (error instanceof DeviceRevoked) {
      this.publish({ revoked: true });
      return;
    }
    this.publish({ online: false });
    for (const stopWaiting of this.waiting.values()) stopWaiting(null);
    this.failures += 1;
    if (this.stopped) return;
    const { first, max } = this.options.backoffMs;
    const delay = Math.min(max, first * 2 ** (this.failures - 1));
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => void this.flush(), delay);
  }

  private async beat(): Promise<void> {
    await this.signOutAfterShift();
    await this.refresh();
    if (this.snapshot.online && this.snapshot.queued) void this.flush();
  }

  /** One question at a time: a slow old answer must never replace a newer one. */
  private refresh(): Promise<void> {
    if (this.refreshing) {
      this.refreshAgain = true;
      return this.refreshing;
    }
    this.refreshing = this.askForState().finally(() => {
      this.refreshing = null;
      if (this.refreshAgain && !this.stopped) {
        this.refreshAgain = false;
        void this.refresh();
      }
    });
    return this.refreshing;
  }

  private async askForState(): Promise<void> {
    const asked = this.options.now();
    try {
      const state = await this.transport.state();
      const answered = this.options.now();
      this.clockOffset = Date.parse(state.serverTime) - (asked + answered) / 2;
      await this.store.saveState(state);
      this.publish({ state, online: true });
    } catch (error) {
      if (error instanceof DeviceRevoked) this.publish({ revoked: true });
      else this.publish({ online: false });
    }
  }

  private async signOutAfterShift(): Promise<void> {
    const until = this.snapshot.operator?.until;
    if (until && this.options.now() + this.clockOffset >= until) await this.setOperator(null);
  }

  private async refuseHere(type: ScanType, code: string): Promise<LocalRefusal | null> {
    const refuse = (reason: LocalReason, detail = {}): LocalRefusal => ({
      id: null,
      outcome: "refused_here",
      reason,
      detail,
    });
    if (!this.snapshot.operator) return refuse("no_operator");
    if (type !== "pass" && type !== "fail") return null;
    const queue = await this.store.queue();
    if (queue.some((q) => q.code === code && (q.type === "pass" || q.type === "fail")))
      return refuse("still_queued");
    if (this.snapshot.online) return null;

    const serial = parseSerial(code);
    const order = this.snapshot.state?.orders.find((o) => o.code === serial?.orderCode);
    if (!serial || !order || serial.number < 1 || serial.number > order.qty) return refuse("unknown_offline");
    const running =
      queue.findLast((q) => q.type === "start_order")?.code ?? this.snapshot.state?.currentOrder;
    if (running !== order.code)
      return refuse("wrong_order_offline", { order: order.code, running: running ?? "–" });
    return null;
  }

  private async publishStored(): Promise<void> {
    const [queue, recent, attention] = await Promise.all([
      this.store.queue(),
      this.store.log(30),
      this.store.attention(),
    ]);
    this.queuedOrder = queue.findLast((q) => q.type === "start_order")?.code ?? null;
    this.publish({ queued: queue.length, recent, attention });
  }

  private publish(change: Partial<Snapshot>): void {
    const next = { ...this.snapshot, ...change };
    this.snapshot = { ...next, runningOrder: this.queuedOrder ?? next.state?.currentOrder ?? null };
    for (const listener of this.listeners) listener();
  }
}

function toWire({ occurredAt, ...scan }: QueuedScan): WireScan {
  return { ...scan, occurredAt: new Date(occurredAt).toISOString() };
}

function pause(ms: number): Promise<null> {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}
