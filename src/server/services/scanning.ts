import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { OFFLINE_AFTER_MS } from "@/domain/board";
import {
  type Detail,
  decideUnitScan,
  type LoadedLot,
  mayResolveLater,
  type RejectReason,
  type Step,
  type StepMaterial,
  type UnitView,
} from "@/domain/scan";
import { inWorkspace, rows, type Tx } from "../db/client";
import {
  defect,
  defectCode,
  lot,
  member,
  scanEvent,
  type scanOutcomes,
  type scanTypes,
  station,
  stationLot,
  terminal,
  unit,
  unitEvent,
  unitMaterial,
  workOrder,
} from "../db/schema";

export type ScanType = (typeof scanTypes)[number];
export type ScanOutcome = (typeof scanOutcomes)[number];

export type IncomingScan = {
  id: string;
  seq: number;
  type: ScanType;
  code: string;
  defectCode: string | null;
  operatorId: string | null;
  occurredAt: Date;
  unattended: boolean;
};

export type ScanAnswer = {
  id: string;
  outcome: ScanOutcome;
  reason: RejectReason | null;
  detail: Detail;
  unattended: boolean;
};

export type BatchResult = { answers: ScanAnswer[]; expectedSeq: number | null; lastSeq: number };

const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

type TerminalRow = typeof terminal.$inferSelect;
type Verdict = {
  outcome: ScanOutcome;
  reason: RejectReason | null;
  detail: Detail;
  unitId?: string;
  lots?: LoadedLot[];
};

const refuse = (reason: RejectReason, detail: Detail = {}): Verdict => ({
  outcome: "rejected",
  reason,
  detail,
});
const accept = (detail: Detail): Verdict => ({ outcome: "accepted", reason: null, detail });

/**
 * Applies scans in the order a terminal made them. Each scan is one transaction holding both its effect and its
 * answer, so a retry of an answered scan returns the stored answer and changes nothing.
 */
export async function receiveScans(
  workspaceId: string,
  terminalId: string,
  scans: IncomingScan[],
): Promise<BatchResult> {
  const answers: ScanAnswer[] = [];
  let lastSeq = 0;
  for (const scan of scans) {
    const step = await inWorkspace(workspaceId, (tx) => receiveOne(tx, terminalId, scan));
    lastSeq = step.lastSeq;
    if (!step.answer) return { answers, expectedSeq: step.lastSeq + 1, lastSeq };
    answers.push(step.answer);
    if (step.finishedOrderId) await completeOrderIfDone(workspaceId, step.finishedOrderId);
  }
  return { answers, expectedSeq: null, lastSeq };
}

async function receiveOne(tx: Tx, terminalId: string, scan: IncomingScan) {
  const [device] = await tx.select().from(terminal).where(eq(terminal.id, terminalId)).for("update");
  if (!device?.stationId || device.revokedAt) throw new Error("Terminal is not usable");

  const [known] = await tx.select().from(scanEvent).where(eq(scanEvent.id, scan.id));
  if (known) {
    const answer = {
      id: known.id,
      outcome: known.outcome,
      reason: known.reason as RejectReason | null,
      detail: known.detail,
      unattended: known.unattended,
    };
    // A retry can mean that the server stopped right after saving the scan and before closing the order.
    return { answer, lastSeq: device.lastSeq, finishedOrderId: await orderFinishedWith(tx, known.unitId) };
  }
  if (scan.seq !== device.lastSeq + 1)
    return { answer: null, lastSeq: device.lastSeq, finishedOrderId: null };

  const receivedAt = new Date();
  const occurredAt = new Date(
    Math.max(Math.min(scan.occurredAt.getTime(), receivedAt.getTime()), receivedAt.getTime() - MAX_AGE_MS),
  );
  const context: ScanContext = { device, stationId: device.stationId, scan: { ...scan, occurredAt } };
  const operator = await activeOperator(tx, scan.operatorId);
  const prepared: Prepared = operator ? await judge(tx, context) : { verdict: refuse("unknown_operator") };
  const { verdict } = prepared;

  await tx.insert(scanEvent).values({
    id: scan.id,
    workspaceId: device.workspaceId,
    terminalId,
    seq: scan.seq,
    type: scan.type,
    lineId: device.lineId,
    stationId: device.stationId,
    operatorId: operator?.id ?? null,
    unitId: verdict.unitId ?? null,
    code: scan.code,
    defectCode: scan.defectCode,
    unattended: scan.unattended,
    occurredAt,
    receivedAt,
    outcome: verdict.outcome,
    reason: verdict.reason,
    detail: verdict.detail,
    lots:
      verdict.outcome === "held"
        ? (verdict.lots?.map(({ itemId, lotId }) => ({ itemId, lotId })) ?? [])
        : null,
    settledAt: verdict.outcome === "held" ? null : receivedAt,
  });
  await tx
    .update(terminal)
    .set({ lastSeq: scan.seq, lastSeenAt: receivedAt })
    .where(eq(terminal.id, terminalId));

  let finishedOrderId: string | null = null;
  if (prepared.commit) {
    await prepared.commit(scan.id);
    await settleHeld(tx, verdict.unitId!);
    finishedOrderId = await orderFinishedWith(tx, verdict.unitId!);
  }
  const answer: ScanAnswer = {
    id: scan.id,
    outcome: verdict.outcome,
    reason: verdict.reason,
    detail: verdict.detail,
    unattended: scan.unattended,
  };
  return { answer, lastSeq: scan.seq, finishedOrderId };
}

async function orderFinishedWith(tx: Tx, unitId: string | null): Promise<string | null> {
  if (!unitId) return null;
  const [found] = await tx.select().from(unit).where(eq(unit.id, unitId));
  return found?.finishedAt ? found.workOrderId : null;
}

const NOT_ABOUT_THE_UNIT: RejectReason[] = ["material_missing", "lot_blocked"];

/** Judges a unit and changes nothing, so that an inspector learns of a refusal before testing the unit. */
export function peekUnit(
  workspaceId: string,
  terminalId: string,
  serial: string,
): Promise<{ reason: RejectReason; detail: Detail } | null> {
  return inWorkspace(workspaceId, async (tx) => {
    const [device] = await tx.select().from(terminal).where(eq(terminal.id, terminalId));
    if (!device?.stationId) return null;
    const scan = {
      type: "pass",
      code: serial,
      defectCode: null,
      operatorId: null,
      occurredAt: new Date(),
      unattended: false,
    } as const;
    const { verdict } = await judgeUnit(tx, { device, stationId: device.stationId, scan });
    if (!verdict.reason || NOT_ABOUT_THE_UNIT.includes(verdict.reason)) return null;
    return { reason: verdict.reason, detail: verdict.detail };
  });
}

type ScanContext = {
  device: Pick<TerminalRow, "workspaceId" | "lineId">;
  stationId: string;
  scan: Pick<IncomingScan, "type" | "code" | "defectCode" | "operatorId" | "occurredAt" | "unattended">;
};
type Prepared = {
  verdict: Verdict;
  commit?: (scanEventId: string) => Promise<void>;
} & Record<never, never>;

async function judge(tx: Tx, context: ScanContext): Promise<Prepared> {
  switch (context.scan.type) {
    case "start_order":
      return { verdict: await startOrder(tx, context) };
    case "load_lot":
      return { verdict: await loadLot(tx, context) };
    default:
      return judgeUnit(tx, context);
  }
}

async function activeOperator(tx: Tx, operatorId: string | null) {
  if (!operatorId) return null;
  const [found] = await tx
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.id, operatorId), eq(member.active, true)));
  return found ?? null;
}

async function startOrder(tx: Tx, { stationId, device, scan }: ScanContext): Promise<Verdict> {
  const [order] = await tx.select().from(workOrder).where(eq(workOrder.code, scan.code));
  if (!order || order.status === "draft") return refuse("unknown_order");
  if (order.status !== "released") return refuse("order_not_open", { order: order.code });
  const here = await rows(
    tx,
    sql`
    select 1 from work_order_step_station where work_order_id = ${order.id} and station_id = ${stationId} limit 1`,
  );
  if (order.lineId !== device.lineId || !here.length) return refuse("order_not_here", { order: order.code });
  await tx.update(station).set({ currentOrderId: order.id }).where(eq(station.id, stationId));
  return accept({ order: order.code });
}

async function loadLot(tx: Tx, { stationId, device, scan }: ScanContext): Promise<Verdict> {
  const [found] = await rows<{
    id: string;
    itemId: string;
    itemCode: string;
    code: string;
    blockReason: string | null;
    blocked: boolean;
  }>(
    tx,
    sql`select l.id, l.item_id as "itemId", i.code as "itemCode", l.code, l.block_reason as "blockReason",
          l.blocked_at is not null as blocked
        from lot l join item i on i.id = l.item_id where l.code = ${scan.code}`,
  );
  if (!found) return refuse("unknown_lot");
  if (found.blocked)
    return refuse("lot_blocked", { lot: found.code, item: found.itemCode, why: found.blockReason });
  const needed = await rows(
    tx,
    sql`
    select 1 from work_order_material m
    join work_order o on o.id = m.work_order_id and o.status = 'released'
    join work_order_step_station s on s.work_order_id = o.id and s.seq = m.step_seq and s.station_id = ${stationId}
    where m.item_id = ${found.itemId} limit 1`,
  );
  if (!needed.length) return refuse("lot_not_needed", { lot: found.code, item: found.itemCode });
  await tx
    .insert(stationLot)
    .values({
      workspaceId: device.workspaceId,
      stationId,
      itemId: found.itemId,
      lotId: found.id,
      loadedAt: scan.occurredAt,
      loadedBy: scan.operatorId,
    })
    .onConflictDoUpdate({
      target: [stationLot.stationId, stationLot.itemId],
      set: { lotId: found.id, loadedAt: scan.occurredAt, loadedBy: scan.operatorId },
    });
  return accept({ lot: found.code, item: found.itemCode });
}

type UnitRow = UnitView & { id: string; lastAt: Date | null; startedAt: Date | null };

/** Locks the order (shared) and then the unit. Closing an order takes the same locks in the same order. */
async function lockUnit(tx: Tx, where: { serial: string } | { id: string }): Promise<UnitRow | null> {
  const match = "id" in where ? eq(unit.id, where.id) : eq(unit.serial, where.serial);
  const [found] = await tx.select({ id: unit.id, orderId: unit.workOrderId }).from(unit).where(match);
  if (!found) return null;
  await tx.select({ id: workOrder.id }).from(workOrder).where(eq(workOrder.id, found.orderId)).for("share");
  await tx.select({ id: unit.id }).from(unit).where(eq(unit.id, found.id)).for("update");
  const [row] = await rows<
    Omit<UnitRow, "lastAt" | "startedAt"> & { lastAt: string | null; startedAt: string | null }
  >(
    tx,
    sql`select u.id, u.serial, u.status, u.next_seq as "nextSeq", u.rework_count as "reworkCount",
          o.id as "orderId", o.code as "orderCode", o.status = 'released' as "orderOpen",
          u.line_id as "lineId", l.code as "lineCode", u.started_at as "startedAt",
          (select max(e.at) from unit_event e where e.unit_id = u.id) as "lastAt"
        from unit u join work_order o on o.id = u.work_order_id join line l on l.id = u.line_id
        where u.id = ${found.id}`,
  );
  if (!row) return null;
  return {
    ...row,
    lastAt: row.lastAt ? new Date(row.lastAt) : null,
    startedAt: row.startedAt ? new Date(row.startedAt) : null,
  };
}

async function orderRoute(tx: Tx, orderId: string): Promise<{ steps: Step[]; materials: StepMaterial[] }> {
  const steps = await rows<Step>(
    tx,
    sql`
    select s.seq, s.name, s.kind,
      array_agg(st.id::text order by st.code) as "stationIds", array_agg(st.code order by st.code) as "stationCodes"
    from work_order_step s
    join work_order_step_station ss on ss.work_order_id = s.work_order_id and ss.seq = s.seq
    join station st on st.id = ss.station_id
    where s.work_order_id = ${orderId} group by s.seq, s.name, s.kind order by s.seq`,
  );
  const materials = await rows<StepMaterial>(
    tx,
    sql`
    select item_id as "itemId", item_code as "itemCode", step_seq as "stepSeq", qty_per_unit::text as "qtyPerUnit"
    from work_order_material where work_order_id = ${orderId} and step_seq is not null`,
  );
  return { steps, materials };
}

async function loadedLots(tx: Tx, stationId: string): Promise<LoadedLot[]> {
  return rows<LoadedLot>(
    tx,
    sql`
    select sl.item_id as "itemId", l.id as "lotId", l.code as "lotCode",
      case when l.blocked_at is null then null else coalesce(l.block_reason, '') end as "blockReason"
    from station_lot sl join lot l on l.id = sl.lot_id where sl.station_id = ${stationId}`,
  );
}

async function judgeUnit(tx: Tx, context: ScanContext, held?: { lots: LoadedLot[] }): Promise<Prepared> {
  const { scan, stationId, device } = context;
  const found = await lockUnit(tx, { serial: scan.code });
  const route = found ? await orderRoute(tx, found.orderId) : { steps: [], materials: [] };
  const lots = held?.lots ?? (await loadedLots(tx, stationId));

  let failure: { id: string } | null = null;
  if (scan.type === "fail") {
    const [code] = await tx
      .select()
      .from(defectCode)
      .where(eq(defectCode.code, scan.defectCode ?? ""));
    if (!code) return { verdict: refuse("unknown_defect") };
    failure = code;
  }

  const [here] = await rows<{ id: string | null; code: string | null }>(
    tx,
    sql`
    select o.id, o.code from station s left join work_order o on o.id = s.current_order_id where s.id = ${stationId}`,
  );
  const startedOrder = here?.id && here.code ? { id: here.id, code: here.code } : null;
  const currentOrder = held && found ? { id: found.orderId, code: found.orderCode } : startedOrder;

  const decision = decideUnitScan({
    result: scan.type === "fail" ? "fail" : "pass",
    unit: found,
    station: { id: stationId, lineId: device.lineId, currentOrder },
    steps: route.steps,
    materials: route.materials,
    loaded: lots,
  });

  if (!decision.ok) {
    if (scan.unattended && mayResolveLater(decision.reason) && found) {
      return {
        verdict: {
          outcome: "held",
          reason: decision.reason,
          detail: decision.detail,
          unitId: found.id,
          lots,
        },
      };
    }
    const silent =
      decision.reason === "step_skipped" && found
        ? await silentStation(tx, route.steps, found.nextSeq)
        : null;
    const detail = silent ? { ...decision.detail, silent } : decision.detail;
    return { verdict: { ...refuse(decision.reason, detail), unitId: found?.id } };
  }

  const current = found!;
  const following = route.steps.find((s) => s.seq === decision.change.nextSeq);
  const detail: Detail = {
    serial: current.serial,
    step: decision.step.name,
    next: decision.change.finished ? null : (following?.name ?? null),
    stations: following?.stationCodes.join(", ") ?? null,
    status: decision.change.status,
  };

  const commit = async (scanEventId: string) => {
    const at = new Date(Math.max(scan.occurredAt.getTime(), current.lastAt?.getTime() ?? 0));
    const [{ attempts }] = (await rows<{ attempts: number }>(
      tx,
      sql`
      select count(*)::int as attempts from unit_event
      where unit_id = ${current.id} and step_seq = ${decision.step.seq} and kind in ('pass', 'fail')`,
    )) as [{ attempts: number }];
    const [event] = await tx
      .insert(unitEvent)
      .values({
        workspaceId: device.workspaceId,
        unitId: current.id,
        workOrderId: current.orderId,
        lineId: current.lineId,
        kind: failure ? "fail" : "pass",
        stepSeq: decision.step.seq,
        stationId,
        attempt: attempts + 1,
        memberId: scan.operatorId,
        scanEventId,
        at,
      })
      .returning({ id: unitEvent.id });
    await tx
      .update(unit)
      .set({
        status: decision.change.status,
        nextSeq: decision.change.nextSeq,
        startedAt: current.startedAt ?? at,
        finishedAt: decision.change.finished ? at : null,
        ...(failure ? { hadDefect: true } : {}),
      })
      .where(eq(unit.id, current.id));
    if (failure) {
      await tx.insert(defect).values({
        workspaceId: device.workspaceId,
        unitId: current.id,
        lineId: current.lineId,
        defectCodeId: failure.id,
        unitEventId: event!.id,
        stepSeq: decision.step.seq,
        foundAt: at,
      });
    }
    if (decision.consume.length) {
      await tx
        .insert(unitMaterial)
        .values(
          decision.consume.map((use) => ({
            workspaceId: device.workspaceId,
            unitId: current.id,
            stationId,
            stepSeq: decision.step.seq,
            at,
            ...use,
          })),
        )
        .onConflictDoNothing();
    }
  };
  return { verdict: { ...accept(detail), unitId: current.id }, commit };
}

async function silentStation(tx: Tx, steps: Step[], nextSeq: number | null): Promise<string | null> {
  const expected = steps.find((s) => s.seq === nextSeq);
  if (!expected) return null;
  const [silent] = await rows<{ code: string }>(
    tx,
    sql`
    select s.code from station s join terminal t on t.station_id = s.id and t.revoked_at is null
    where s.id in ${expected.stationIds} group by s.code
    having max(t.last_seen_at) < now() - make_interval(secs => ${OFFLINE_AFTER_MS / 1000}) limit 1`,
  );
  return silent?.code ?? null;
}

/** Applies held scans of a unit, oldest first, as long as each one unblocks the next. The unit is already locked. */
export async function settleHeld(tx: Tx, unitId: string): Promise<void> {
  const waiting = await tx
    .select()
    .from(scanEvent)
    .where(and(eq(scanEvent.unitId, unitId), eq(scanEvent.outcome, "held")))
    .orderBy(scanEvent.occurredAt, scanEvent.seq);
  let progressed = true;
  while (progressed && waiting.length) {
    progressed = false;
    for (const event of [...waiting]) {
      const lots = await lotsByIds(tx, event.lots ?? []);
      const context: ScanContext = { device: event, stationId: event.stationId, scan: event };
      const { verdict, commit } = await judgeUnit(tx, context, { lots });
      if (verdict.outcome === "held") continue;
      waiting.splice(waiting.indexOf(event), 1);
      await tx
        .update(scanEvent)
        .set({
          outcome: verdict.outcome,
          reason: verdict.reason,
          detail: verdict.detail,
          settledAt: new Date(),
        })
        .where(eq(scanEvent.id, event.id));
      if (commit) {
        await commit(event.id);
        progressed = true;
        break;
      }
    }
  }
}

async function lotsByIds(tx: Tx, held: { itemId: string; lotId: string }[]): Promise<LoadedLot[]> {
  if (!held.length) return [];
  const found = await tx
    .select()
    .from(lot)
    .where(sql`${lot.id} in ${held.map((l) => l.lotId)}`);
  return found.map((l) => ({
    itemId: l.itemId,
    lotId: l.id,
    lotCode: l.code,
    blockReason: l.blockedAt ? (l.blockReason ?? "") : null,
  }));
}

/**
 * Runs after the scan committed. Doing it inside would make every scan of an order wait for the others.
 * It can run any number of times.
 */
export async function completeOrderIfDone(workspaceId: string, orderId: string): Promise<void> {
  await inWorkspace(workspaceId, (tx) =>
    tx.execute(sql`
      update work_order o set status = 'completed', completed_at = now()
      where o.id = ${orderId} and o.status = 'released'
        and not exists (select 1 from unit u where u.work_order_id = o.id and u.finished_at is null)`),
  );
}
