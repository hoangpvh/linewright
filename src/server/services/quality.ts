import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { decideRework } from "@/domain/scan";
import { type Actor, record } from "../audit";
import { rows, type Tx } from "../db/client";
import { defect, defectCode, unit, unitEvent, workOrder } from "../db/schema";
import { Refusal } from "../errors";
import { settleHeld } from "./scanning";

async function lockForDecision(tx: Tx, serial: string, orderLock: "share" | "update") {
  const [found] = await tx.select().from(unit).where(eq(unit.serial, serial));
  if (!found) throw new Refusal("not_found");
  const [order] = await tx.select().from(workOrder).where(eq(workOrder.id, found.workOrderId)).for(orderLock);
  const [locked] = await tx.select().from(unit).where(eq(unit.id, found.id)).for("update");
  return { unit: locked!, order: order! };
}

async function openDefect(tx: Tx, unitId: string) {
  const [open] = await tx
    .select()
    .from(defect)
    .where(and(eq(defect.unitId, unitId), eq(defect.resolution, "open")));
  return open ?? null;
}

type Locked = Awaited<ReturnType<typeof lockForDecision>>;

async function addEvent(
  tx: Tx,
  { unit: u }: Locked,
  actor: Actor,
  kind: "fail" | "rework" | "scrap",
  stepSeq: number | null,
  note: string | null,
) {
  const [event] = await tx
    .insert(unitEvent)
    .values({
      workspaceId: u.workspaceId,
      unitId: u.id,
      workOrderId: u.workOrderId,
      lineId: u.lineId,
      kind,
      stepSeq,
      memberId: actor.memberId,
      note,
      at: new Date(),
    })
    .returning({ id: unitEvent.id });
  return event!.id;
}

/** A defect found away from a station, for example by a final inspector. A finished unit is reopened. */
export async function sendToRepair(
  tx: Tx,
  actor: Actor,
  serial: string,
  defectCodeId: string,
  note: string | null,
) {
  const locked = await lockForDecision(tx, serial, "update");
  const { unit: u, order } = locked;
  if (order.status === "closed") throw new Refusal("order_closed", { order: order.code });
  if (u.status !== "in_process" && u.status !== "completed")
    throw new Refusal("unit_not_on_line", { serial });
  const [code] = await tx.select().from(defectCode).where(eq(defectCode.id, defectCodeId));
  if (!code) throw new Refusal("unknown_choice", {}, "defectCodeId");
  const [last] = await rows<{ seq: number }>(
    tx,
    sql`
    select max(seq)::int as seq from work_order_step where work_order_id = ${order.id}`,
  );
  const stepSeq = u.nextSeq ?? last!.seq;
  if (order.status === "completed") {
    await tx
      .update(workOrder)
      .set({ status: "released", completedAt: null })
      .where(eq(workOrder.id, order.id));
  }
  const unitEventId = await addEvent(tx, locked, actor, "fail", stepSeq, note);
  await tx
    .update(unit)
    .set({ status: "in_repair", nextSeq: stepSeq, finishedAt: null, hadDefect: true })
    .where(eq(unit.id, u.id));
  await tx.insert(defect).values({
    workspaceId: u.workspaceId,
    unitId: u.id,
    lineId: u.lineId,
    defectCodeId: code.id,
    unitEventId,
    stepSeq,
    foundAt: new Date(),
  });
  await record(tx, actor, "unit.repair", serial, { defect: code.code });
}

export async function returnToLine(tx: Tx, actor: Actor, serial: string, returnSeq: number, cause: string) {
  const locked = await lockForDecision(tx, serial, "share");
  const { unit: u, order } = locked;
  const open = await openDefect(tx, u.id);
  const steps = await rows<{ seq: number }>(
    tx,
    sql`select seq from work_order_step where work_order_id = ${order.id}`,
  );
  const decision = decideRework(
    {
      status: u.status,
      failedSeq: open?.stepSeq ?? u.nextSeq ?? 0,
      reworkCount: u.reworkCount,
      reworkLimit: order.reworkLimit ?? 0,
      steps,
    },
    returnSeq,
  );
  if (!decision.ok) throw new Refusal(decision.problem, { serial, limit: order.reworkLimit ?? 0 });
  await addEvent(tx, locked, actor, "rework", returnSeq, cause);
  await tx
    .update(unit)
    .set({ status: "in_process", nextSeq: returnSeq, reworkCount: u.reworkCount + 1 })
    .where(eq(unit.id, u.id));
  await tx
    .update(defect)
    .set({ resolution: "reworked", cause, returnSeq, resolvedBy: actor.memberId, resolvedAt: new Date() })
    .where(and(eq(defect.unitId, u.id), eq(defect.resolution, "open")));
  await record(tx, actor, "unit.rework", serial, { step: returnSeq, cause });
  await settleHeld(tx, u.id);
}

/** Returns the order, so that the caller can complete it once this is committed. */
export async function scrapUnit(tx: Tx, actor: Actor, serial: string, cause: string): Promise<string> {
  const locked = await lockForDecision(tx, serial, "share");
  const { unit: u } = locked;
  if (u.status !== "in_repair") throw new Refusal("not_in_repair", { serial });
  const at = new Date();
  await addEvent(tx, locked, actor, "scrap", u.nextSeq, cause);
  await tx.update(unit).set({ status: "scrapped", nextSeq: null, finishedAt: at }).where(eq(unit.id, u.id));
  await tx
    .update(defect)
    .set({ resolution: "scrapped", cause, resolvedBy: actor.memberId, resolvedAt: at })
    .where(and(eq(defect.unitId, u.id), eq(defect.resolution, "open")));
  await record(tx, actor, "unit.scrap", serial, { cause });
  return u.workOrderId;
}
