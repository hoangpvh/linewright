import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { type BomEdge, type BomItem, type BomProblem, explode, type Requirement } from "@/domain/bom";
import { orderCode } from "@/domain/codes";
import { localDate } from "@/domain/shift";
import { type Actor, record } from "../audit";
import { rows, type Tx } from "../db/client";
import {
  bom,
  item,
  line,
  routing,
  unit,
  unitEvent,
  workOrder,
  workOrderMaterial,
  workOrderStep,
  workOrderStepStation,
} from "../db/schema";
import { Refusal } from "../errors";

export async function loadBomGraph(tx: Tx): Promise<{ items: BomItem[]; edges: BomEdge[] }> {
  const items = await tx
    .select({ id: item.id, code: item.code, kind: item.kind, roundingStep: item.roundingStep })
    .from(item);
  const edges = await rows<BomEdge>(
    tx,
    sql`
    select b.item_id as "parentId", l.component_id as "componentId", l.qty_per::text as "qtyPer", l.scrap_pct::text as "scrapPct"
    from bom_line l join bom b on b.id = l.bom_id and b.status = 'active' order by l.position`,
  );
  return { items, edges };
}

export type RouteStep = {
  seq: number;
  name: string;
  kind: "process" | "inspect";
  cycleSeconds: number;
  stations: { id: string; code: string; name: string; archived: boolean }[];
  materials: { id: string; code: string; name: string }[];
};

export async function loadRoute(tx: Tx, itemId: string, lineId: string) {
  const [active] = await tx
    .select()
    .from(routing)
    .where(and(eq(routing.itemId, itemId), eq(routing.lineId, lineId), eq(routing.status, "active")));
  if (!active) return null;
  const steps = await rows<RouteStep>(
    tx,
    sql`
    select s.seq, s.name, s.kind, s.cycle_seconds as "cycleSeconds",
      coalesce((select json_agg(json_build_object('id', st.id, 'code', st.code, 'name', st.name, 'archived', st.archived_at is not null) order by st.code)
        from routing_step_station ss join station st on st.id = ss.station_id where ss.step_id = s.id), '[]') as stations,
      coalesce((select json_agg(json_build_object('id', i.id, 'code', i.code, 'name', i.name) order by i.code)
        from routing_step_material sm join item i on i.id = sm.item_id where sm.step_id = s.id), '[]') as materials
    from routing_step s where s.routing_id = ${active.id} order by s.seq`,
  );
  return { id: active.id, version: active.version, steps };
}

export type ReleaseProblem =
  | { kind: "bom"; problem: BomProblem }
  | { kind: "no_routing" }
  | { kind: "step_without_station"; step: string }
  | { kind: "material_not_in_bom"; step: string; code: string };

export async function planRelease(tx: Tx, order: { itemId: string; lineId: string; qty: number }) {
  const { items, edges } = await loadBomGraph(tx);
  const explosion = explode(order.itemId, order.qty, items, edges);
  const route = await loadRoute(tx, order.itemId, order.lineId);
  const [activeBom] = await tx
    .select({ version: bom.version })
    .from(bom)
    .where(and(eq(bom.itemId, order.itemId), eq(bom.status, "active")));

  const problems: ReleaseProblem[] = [];
  const requirements: Requirement[] = explosion.ok ? explosion.requirements : [];
  if (!explosion.ok) problems.push({ kind: "bom", problem: explosion });
  if (!route) problems.push({ kind: "no_routing" });
  const inBom = new Set(requirements.map((r) => r.itemId));
  for (const step of route?.steps ?? []) {
    if (!step.stations.some((s) => !s.archived))
      problems.push({ kind: "step_without_station", step: step.name });
    if (!explosion.ok) continue;
    for (const material of step.materials) {
      if (!inBom.has(material.id))
        problems.push({ kind: "material_not_in_bom", step: step.name, code: material.code });
    }
  }
  return { problems, requirements, route, bomVersion: activeBom?.version ?? null };
}

export type OrderInput = { itemId: string; lineId: string; qty: number; dueDate: string };

async function checkOrderInput(tx: Tx, input: OrderInput): Promise<void> {
  const [product] = await tx
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.id, input.itemId), eq(item.kind, "product"), isNull(item.archivedAt)));
  if (!product) throw new Refusal("unknown_choice", {}, "itemId");
  const [target] = await tx
    .select({ id: line.id })
    .from(line)
    .where(and(eq(line.id, input.lineId), isNull(line.archivedAt)));
  if (!target) throw new Refusal("unknown_choice", {}, "lineId");
}

export async function createOrder(
  tx: Tx,
  actor: Actor,
  timezone: string,
  input: OrderInput,
): Promise<string> {
  await checkOrderInput(tx, input);
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`order:${actor.workspaceId}`}, 0))`);
  const yearMonth = localDate(new Date(), timezone).slice(2, 7).replace("-", "");
  const [latest] = await rows<{ sequence: number | null }>(
    tx,
    sql`
    select max(split_part(code, '-', 2)::int) as sequence from work_order where code like ${`WO${yearMonth}-%`}`,
  );
  const code = orderCode(yearMonth, (latest?.sequence ?? 0) + 1);
  await tx
    .insert(workOrder)
    .values({ workspaceId: actor.workspaceId, createdBy: actor.memberId, code, ...input });
  await record(tx, actor, "order.create", code, { qty: input.qty, dueDate: input.dueDate });
  return code;
}

async function lockOrder(tx: Tx, code: string) {
  const [order] = await tx.select().from(workOrder).where(eq(workOrder.code, code)).for("update");
  if (!order) throw new Refusal("not_found");
  return order;
}

export async function updateOrder(tx: Tx, actor: Actor, code: string, input: OrderInput): Promise<void> {
  const order = await lockOrder(tx, code);
  if (order.status !== "draft") throw new Refusal("order_frozen", { order: code });
  await checkOrderInput(tx, input);
  await tx.update(workOrder).set(input).where(eq(workOrder.id, order.id));
  await record(tx, actor, "order.update", code, { qty: input.qty, dueDate: input.dueDate });
}

export async function deleteOrder(tx: Tx, actor: Actor, code: string): Promise<void> {
  const order = await lockOrder(tx, code);
  if (order.status !== "draft") throw new Refusal("order_frozen", { order: code });
  await tx.delete(workOrder).where(eq(workOrder.id, order.id));
  await record(tx, actor, "order.delete", code);
}

/** Copies materials and route into the order, creates the units and opens it for scanning. */
export async function releaseOrder(tx: Tx, actor: Actor, code: string): Promise<void> {
  const order = await lockOrder(tx, code);
  if (order.status !== "draft") throw new Refusal("order_frozen", { order: code });
  const plan = await planRelease(tx, order);
  if (plan.problems.length || !plan.route) throw new Refusal("order_not_ready", { order: code });

  const items = await tx.select().from(item);
  const itemById = new Map(items.map((i) => [i.id, i]));
  const stepOfMaterial = new Map(
    plan.route.steps.flatMap((s) => s.materials.map((m) => [m.id, s.seq] as const)),
  );
  const owner = { workspaceId: order.workspaceId, workOrderId: order.id };

  await tx.insert(workOrderMaterial).values(
    plan.requirements.map((need) => {
      const material = itemById.get(need.itemId)!;
      return {
        ...owner,
        ...need,
        itemCode: material.code,
        itemName: material.name,
        unit: material.unit,
        stepSeq: stepOfMaterial.get(need.itemId) ?? null,
      };
    }),
  );
  await tx.insert(workOrderStep).values(
    plan.route.steps.map(({ seq, name, kind, cycleSeconds }) => ({
      ...owner,
      seq,
      name,
      kind,
      cycleSeconds,
    })),
  );
  await tx
    .insert(workOrderStepStation)
    .values(
      plan.route.steps.flatMap((s) =>
        s.stations.filter((st) => !st.archived).map((st) => ({ ...owner, seq: s.seq, stationId: st.id })),
      ),
    );
  await tx.execute(sql`
    insert into unit (workspace_id, work_order_id, line_id, number, serial, next_seq)
    select ${order.workspaceId}, ${order.id}, ${order.lineId}, n, ${order.code} || '-' || lpad(n::text, 4, '0'), ${plan.route.steps[0]!.seq}
    from generate_series(1, ${order.qty}::int) n`);
  await tx
    .update(workOrder)
    .set({
      status: "released",
      releasedAt: new Date(),
      releasedBy: actor.memberId,
      bomVersion: plan.bomVersion,
      routingVersion: plan.route.version,
      reworkLimit: itemById.get(order.itemId)!.reworkLimit,
    })
    .where(eq(workOrder.id, order.id));
  await record(tx, actor, "order.release", code, {
    qty: order.qty,
    bom: plan.bomVersion,
    routing: plan.route.version,
  });
}

/** Ends an order early. Units not started are voided. Units already on the line must be finished or scrapped first. */
export async function closeOrder(tx: Tx, actor: Actor, code: string): Promise<number> {
  const order = await lockOrder(tx, code);
  if (order.status !== "released") throw new Refusal("order_not_released", { order: code });
  const [open] = await rows<{ count: number }>(
    tx,
    sql`
    select count(*)::int as count from unit where work_order_id = ${order.id} and status in ('in_process', 'in_repair')`,
  );
  if (open?.count) throw new Refusal("units_on_line", { count: open.count });
  const at = new Date();
  const voided = await tx
    .update(unit)
    .set({ status: "voided", nextSeq: null, finishedAt: at })
    .where(and(eq(unit.workOrderId, order.id), eq(unit.status, "waiting")))
    .returning({ id: unit.id });
  for (let i = 0; i < voided.length; i += 1000) {
    await tx.insert(unitEvent).values(
      voided.slice(i, i + 1000).map(({ id }) => ({
        workspaceId: order.workspaceId,
        unitId: id,
        workOrderId: order.id,
        lineId: order.lineId,
        kind: "void" as const,
        memberId: actor.memberId,
        at,
      })),
    );
  }
  await tx.update(workOrder).set({ status: "closed", closedAt: at }).where(eq(workOrder.id, order.id));
  await record(tx, actor, "order.close", code, { voided: voided.length });
  return voided.length;
}
