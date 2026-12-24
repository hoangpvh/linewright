import { type DBSchema, type IDBPDatabase, openDB } from "idb";
import type { Detail, RejectReason } from "@/domain/scan";
import type { LocalReason, ScanOutcome, ScanType, StationState, WireAnswer } from "./protocol";

export type QueuedScan = {
  seq: number;
  id: string;
  type: ScanType;
  code: string;
  defectCode: string | null;
  operatorId: string | null;
  occurredAt: number;
  /** The operator was told "saved" and moved on. */
  unattended: boolean;
};

export type LogEntry = {
  id: string;
  at: number;
  type: ScanType;
  code: string;
  defectCode: string | null;
  outcome: ScanOutcome | "queued";
  reason: RejectReason | LocalReason | null;
  detail: Detail;
  /** Refused after the operator had moved on: somebody has to look at the unit. */
  needsAttention: boolean;
};

export type Operator = {
  id: string;
  name: string;
  /** The end of the shift in which they signed in. The next shift must not work under their name. */
  until: number | null;
};

interface Schema extends DBSchema {
  queue: { key: number; value: QueuedScan };
  log: { key: string; value: LogEntry; indexes: { at: number } };
  meta: { key: string; value: number | StationState | Operator | null };
}

const LOG_LIMIT = 200;

/** Everything a tablet must not forget. Each method is one IndexedDB transaction, so tabs cannot interleave. */
export class TerminalStore {
  private constructor(private readonly db: IDBPDatabase<Schema>) {}

  static async open(terminalId: string): Promise<TerminalStore> {
    const db = await openDB<Schema>(`terminal-${terminalId}`, 1, {
      upgrade(database) {
        database.createObjectStore("queue", { keyPath: "seq" });
        database.createObjectStore("log", { keyPath: "id" }).createIndex("at", "at");
        database.createObjectStore("meta");
      },
    });
    return new TerminalStore(db);
  }

  async append(scan: Omit<QueuedScan, "seq">): Promise<QueuedScan> {
    const tx = this.db.transaction(["queue", "log", "meta"], "readwrite", { durability: "strict" });
    const seq = ((await tx.objectStore("meta").get("nextSeq")) as number | undefined) ?? 1;
    const queued = { ...scan, seq };
    await Promise.all([
      tx.objectStore("queue").put(queued),
      tx.objectStore("meta").put(seq + 1, "nextSeq"),
      tx.objectStore("log").put(asQueued(queued)),
      tx.done,
    ]);
    return queued;
  }

  queue(limit?: number): Promise<QueuedScan[]> {
    return this.db.getAll("queue", undefined, limit);
  }

  /**
   * Stores answers and empties the queue. A scan sent while the operator was still waiting may be refused for a
   * skipped step after they moved on. It is queued again as unattended, so that the server can hold it.
   */
  async settle(answers: WireAnswer[]): Promise<LogEntry[]> {
    const tx = this.db.transaction(["queue", "log", "meta"], "readwrite", { durability: "strict" });
    const queued = await tx.objectStore("queue").getAll();
    const settled: LogEntry[] = [];
    for (const answer of answers) {
      const scan = queued.find((q) => q.id === answer.id);
      if (!scan) continue;
      await tx.objectStore("queue").delete(scan.seq);
      const before = await tx.objectStore("log").get(answer.id);
      const at = before?.at ?? scan.occurredAt;
      if (scan.unattended && !answer.unattended && answer.reason === "step_skipped") {
        const again = {
          ...scan,
          id: crypto.randomUUID(),
          seq: (await tx.objectStore("meta").get("nextSeq")) as number,
        };
        await tx.objectStore("queue").put(again);
        await tx.objectStore("meta").put(again.seq + 1, "nextSeq");
        await tx.objectStore("log").delete(scan.id);
        await tx.objectStore("log").put({ ...asQueued(again), at });
        continue;
      }
      const entry: LogEntry = {
        ...asQueued(scan),
        at,
        outcome: answer.outcome,
        reason: answer.reason,
        detail: answer.detail,
        needsAttention: scan.unattended && answer.outcome === "rejected",
      };
      await tx.objectStore("log").put(entry);
      settled.push(entry);
    }
    await tx.done;
    await this.trimLog();
    return settled;
  }

  /** Marks a scan whose operator stops waiting. Returns the entry if the answer came at the same moment. */
  async leave(id: string): Promise<LogEntry | null> {
    const tx = this.db.transaction(["queue", "log"], "readwrite", { durability: "strict" });
    const scan = (await tx.objectStore("queue").getAll()).find((q) => q.id === id);
    if (scan) await tx.objectStore("queue").put({ ...scan, unattended: true });
    const entry = await tx.objectStore("log").get(id);
    await tx.done;
    return scan ? null : (entry ?? null);
  }

  /** The server is behind or ahead, for example after this browser lost its storage. Keeps ids and order. */
  async renumber(firstSeq: number): Promise<void> {
    const tx = this.db.transaction(["queue", "meta"], "readwrite", { durability: "strict" });
    const queued = await tx.objectStore("queue").getAll();
    await tx.objectStore("queue").clear();
    for (const [index, scan] of queued.entries())
      await tx.objectStore("queue").put({ ...scan, seq: firstSeq + index });
    await tx.objectStore("meta").put(firstSeq + queued.length, "nextSeq");
    await tx.done;
  }

  async log(limit: number): Promise<LogEntry[]> {
    const entries: LogEntry[] = [];
    let cursor = await this.db.transaction("log").store.index("at").openCursor(null, "prev");
    while (cursor && entries.length < limit) {
      entries.push(cursor.value);
      cursor = await cursor.continue();
    }
    return entries;
  }

  async attention(): Promise<LogEntry[]> {
    return (await this.db.getAll("log")).filter((e) => e.needsAttention).sort((a, b) => a.at - b.at);
  }

  async acknowledge(id: string): Promise<void> {
    const tx = this.db.transaction("log", "readwrite");
    const entry = await tx.store.get(id);
    if (entry) await tx.store.put({ ...entry, needsAttention: false });
    await tx.done;
  }

  async state(): Promise<StationState | null> {
    return ((await this.db.get("meta", "state")) as StationState | undefined) ?? null;
  }

  async saveState(state: StationState): Promise<void> {
    await this.db.put("meta", state, "state");
  }

  async operator(): Promise<Operator | null> {
    return ((await this.db.get("meta", "operator")) as Operator | null | undefined) ?? null;
  }

  async saveOperator(operator: Operator | null): Promise<void> {
    await this.db.put("meta", operator, "operator");
  }

  close(): void {
    this.db.close();
  }

  private async trimLog(): Promise<void> {
    const tx = this.db.transaction("log", "readwrite");
    let excess = (await tx.store.count()) - LOG_LIMIT;
    let cursor = await tx.store.index("at").openCursor();
    while (cursor && excess > 0) {
      if (cursor.value.outcome !== "queued" && !cursor.value.needsAttention) {
        await cursor.delete();
        excess -= 1;
      }
      cursor = await cursor.continue();
    }
    await tx.done;
  }
}

export function asQueued(scan: QueuedScan): LogEntry {
  const { id, type, code, defectCode, occurredAt } = scan;
  return {
    id,
    type,
    code,
    defectCode,
    at: occurredAt,
    outcome: "queued",
    reason: null,
    detail: {},
    needsAttention: false,
  };
}
