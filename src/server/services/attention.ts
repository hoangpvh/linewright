import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import type { Detail, RejectReason } from "@/domain/scan";
import { type Actor, record } from "../audit";
import { rows, type Tx } from "../db/client";
import { scanEvent } from "../db/schema";
import { Refusal } from "../errors";
import type { ScanType } from "./scanning";

export type AttentionItem = {
  id: string;
  type: ScanType;
  code: string;
  outcome: "held" | "rejected";
  reason: RejectReason;
  detail: Detail;
  occurredAt: string;
  receivedAt: string;
  line: string;
  station: string;
  operator: string | null;
  isUnit: boolean;
};

const OPEN = sql`e.outcome <> 'accepted' and e.handled_at is null and (e.outcome = 'held' or e.unattended)`;

/** Scans that the operator believed were saved, but that changed nothing yet. */
export function listAttention(tx: Tx): Promise<AttentionItem[]> {
  return rows<AttentionItem>(
    tx,
    sql`
    select e.id, e.type, e.code, e.outcome, e.reason, e.detail, e.occurred_at as "occurredAt", e.received_at as "receivedAt",
      l.code as line, s.code as station, m.name as operator, e.unit_id is not null as "isUnit"
    from scan_event e join line l on l.id = e.line_id join station s on s.id = e.station_id left join member m on m.id = e.operator_id
    where ${OPEN} order by e.occurred_at limit 200`,
  );
}

export async function countAttention(tx: Tx): Promise<number> {
  const [found] = await rows<{ n: number }>(
    tx,
    sql`select count(*)::int as n from scan_event e where ${OPEN}`,
  );
  return found?.n ?? 0;
}

/** Marks a refused scan as looked at, or gives up on a held one so that it can no longer be applied. */
export async function resolveAttention(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [event] = await tx
    .select()
    .from(scanEvent)
    .where(and(eq(scanEvent.id, id), isNull(scanEvent.handledAt), ne(scanEvent.outcome, "accepted")));
  if (!event) throw new Refusal("not_found");
  if (event.unitId) await tx.execute(sql`select id from unit where id = ${event.unitId} for update`);
  const now = new Date();
  const [resolved] = await tx
    .update(scanEvent)
    .set({
      handledAt: now,
      handledBy: actor.memberId,
      ...(event.outcome === "held"
        ? { outcome: "rejected" as const, reason: "dismissed", settledAt: now }
        : {}),
    })
    .where(and(eq(scanEvent.id, id), eq(scanEvent.outcome, event.outcome)))
    .returning({ id: scanEvent.id });
  if (!resolved) throw new Refusal("not_found");
  await record(tx, actor, event.outcome === "held" ? "scan.dismissed" : "scan.handled", event.code, {
    reason: event.reason,
  });
}
