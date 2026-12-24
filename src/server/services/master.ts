import "server-only";
import { and, eq, isNull, max, ne, sql } from "drizzle-orm";
import { explode } from "@/domain/bom";
import { type Actor, record } from "../audit";
import type { Tx } from "../db/client";
import {
  bom,
  bomLine,
  defectCode,
  type ItemKind,
  item,
  line,
  routing,
  routingStep,
  routingStepMaterial,
  routingStepStation,
  type StepKind,
  station,
} from "../db/schema";
import { Refusal } from "../errors";
import { loadBomGraph } from "./orders";

export type ItemInput = {
  code: string;
  name: string;
  kind: ItemKind;
  unit: string;
  roundingStep: string;
  reworkLimit: number;
};

export async function saveItem(tx: Tx, actor: Actor, id: string | null, input: ItemInput): Promise<string> {
  const [clash] = await tx
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.code, input.code), id ? ne(item.id, id) : undefined));
  if (clash) throw new Refusal("code_taken", { code: input.code }, "code");
  if (id) {
    const [before] = await tx.select().from(item).where(eq(item.id, id));
    if (!before) throw new Refusal("not_found");
    await tx
      .update(item)
      .set({ ...input, kind: before.kind })
      .where(eq(item.id, id));
    await record(tx, actor, "item.save", input.code, { name: input.name });
    return id;
  }
  const [created] = await tx
    .insert(item)
    .values({ workspaceId: actor.workspaceId, ...input })
    .returning({ id: item.id });
  await record(tx, actor, "item.save", input.code, { name: input.name, created: true });
  return created!.id;
}

export async function archiveItem(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [target] = await tx.select().from(item).where(eq(item.id, id));
  if (!target) throw new Refusal("not_found");
  const { edges, items } = await loadBomGraph(tx);
  const parent = edges.find((edge) => edge.componentId === id);
  if (parent)
    throw new Refusal("item_in_use", { code: items.find((i) => i.id === parent.parentId)?.code ?? "" });
  await tx.update(item).set({ archivedAt: new Date() }).where(eq(item.id, id));
  await record(tx, actor, "item.archive", target.code);
}

export type BomLineInput = { componentId: string; qtyPer: string; scrapPct: string };

/** Saves the lines as a new version. Orders already released keep the version they were released with. */
export async function saveBom(tx: Tx, actor: Actor, itemId: string, lines: BomLineInput[]): Promise<number> {
  const [parent] = await tx.select().from(item).where(eq(item.id, itemId)).for("update");
  if (!parent || parent.kind === "material") throw new Refusal("not_found");
  if (!lines.length) throw new Refusal("bom_empty");
  if (new Set(lines.map((l) => l.componentId)).size !== lines.length) throw new Refusal("bom_duplicate");

  const graph = await loadBomGraph(tx);
  const known = new Map(graph.items.map((i) => [i.id, i]));
  for (const { componentId } of lines) {
    const component = known.get(componentId);
    if (!component || component.kind === "product") throw new Refusal("unknown_choice");
  }
  const edges = [
    ...graph.edges.filter((e) => e.parentId !== itemId),
    ...lines.map((l) => ({ parentId: itemId, ...l })),
  ];
  const check = explode(itemId, 1, graph.items, edges);
  if (!check.ok && check.problem === "cycle")
    throw new Refusal("bom_cycle", { path: check.path.join(" → ") });

  const [latest] = await tx
    .select({ version: max(bom.version) })
    .from(bom)
    .where(eq(bom.itemId, itemId));
  const version = (latest?.version ?? 0) + 1;
  await tx
    .update(bom)
    .set({ status: "retired" })
    .where(and(eq(bom.itemId, itemId), eq(bom.status, "active")));
  const [created] = await tx
    .insert(bom)
    .values({ workspaceId: actor.workspaceId, itemId, version, createdBy: actor.memberId })
    .returning({ id: bom.id });
  await tx
    .insert(bomLine)
    .values(
      lines.map((l, position) => ({ workspaceId: actor.workspaceId, bomId: created!.id, position, ...l })),
    );
  await record(tx, actor, "bom.activate", parent.code, { version, lines: lines.length });
  return version;
}

export type RouteStepInput = {
  name: string;
  kind: StepKind;
  cycleSeconds: number;
  stationIds: string[];
  materialIds: string[];
};

const STEP_INTERVAL = 10;

export async function saveRoute(
  tx: Tx,
  actor: Actor,
  itemId: string,
  lineId: string,
  steps: RouteStepInput[],
): Promise<number> {
  const [product] = await tx
    .select()
    .from(item)
    .where(and(eq(item.id, itemId), eq(item.kind, "product")))
    .for("update");
  const [target] = await tx
    .select()
    .from(line)
    .where(and(eq(line.id, lineId), isNull(line.archivedAt)));
  if (!product || !target) throw new Refusal("not_found");
  if (!steps.length) throw new Refusal("route_empty");

  const stations = await tx
    .select()
    .from(station)
    .where(and(eq(station.lineId, lineId), isNull(station.archivedAt)));
  const allowed = new Set(stations.map((s) => s.id));
  const traced = steps.flatMap((s) => s.materialIds);
  if (new Set(traced).size !== traced.length) throw new Refusal("material_twice");
  for (const step of steps) {
    if (!step.stationIds.length) throw new Refusal("step_needs_station", { step: step.name });
    if (step.stationIds.some((id) => !allowed.has(id))) throw new Refusal("unknown_choice");
  }

  const [latest] = await tx
    .select({ version: max(routing.version) })
    .from(routing)
    .where(and(eq(routing.itemId, itemId), eq(routing.lineId, lineId)));
  const version = (latest?.version ?? 0) + 1;
  await tx
    .update(routing)
    .set({ status: "retired" })
    .where(and(eq(routing.itemId, itemId), eq(routing.lineId, lineId), eq(routing.status, "active")));
  const { workspaceId } = actor;
  const [created] = await tx
    .insert(routing)
    .values({ workspaceId, itemId, lineId, version, createdBy: actor.memberId })
    .returning({ id: routing.id });
  const saved = await tx
    .insert(routingStep)
    .values(
      steps.map(({ name, kind, cycleSeconds }, index) => ({
        workspaceId,
        routingId: created!.id,
        seq: (index + 1) * STEP_INTERVAL,
        name,
        kind,
        cycleSeconds,
      })),
    )
    .returning({ id: routingStep.id, seq: routingStep.seq });
  const stepId = (index: number) => saved.find((s) => s.seq === (index + 1) * STEP_INTERVAL)!.id;
  await tx
    .insert(routingStepStation)
    .values(
      steps.flatMap((s, i) =>
        s.stationIds.map((stationId) => ({ workspaceId, stepId: stepId(i), stationId })),
      ),
    );
  if (traced.length) {
    await tx
      .insert(routingStepMaterial)
      .values(
        steps.flatMap((s, i) => s.materialIds.map((id) => ({ workspaceId, stepId: stepId(i), itemId: id }))),
      );
  }
  await record(tx, actor, "routing.activate", product.code, {
    line: target.code,
    version,
    steps: steps.length,
  });
  return version;
}

export async function countSetup(tx: Tx) {
  const result = await tx.execute(sql`
    select
      (select count(*)::int from station where archived_at is null) as stations,
      (select count(*)::int from item where kind = 'product' and archived_at is null) as products,
      (select count(*)::int from bom b join item i on i.id = b.item_id where b.status = 'active' and i.kind = 'product') as boms,
      (select count(*)::int from routing where status = 'active') as routes,
      (select count(*)::int from work_order where status <> 'draft') as released,
      (select count(*)::int from unit_event where kind = 'pass') as scans`);
  return result.rows[0] as {
    stations: number;
    products: number;
    boms: number;
    routes: number;
    released: number;
    scans: number;
  };
}

export type DefectCodeRow = { id: string; code: string; name: string };

export function listDefectCodes(tx: Tx): Promise<DefectCodeRow[]> {
  return tx
    .select({ id: defectCode.id, code: defectCode.code, name: defectCode.name })
    .from(defectCode)
    .where(isNull(defectCode.archivedAt))
    .orderBy(defectCode.code);
}

/** An archived code that is entered again comes back, because past defects still point to it. */
export async function saveDefectCode(
  tx: Tx,
  actor: Actor,
  id: string | null,
  input: { code: string; name: string },
): Promise<void> {
  const [clash] = await tx
    .select()
    .from(defectCode)
    .where(and(eq(defectCode.code, input.code), id ? ne(defectCode.id, id) : undefined));
  const revived = !id && clash?.archivedAt ? clash.id : null;
  if (clash && !revived) throw new Refusal("code_taken", { code: input.code }, "code");
  const target = id ?? revived;
  const saved = target
    ? await tx
        .update(defectCode)
        .set({ ...input, archivedAt: null })
        .where(eq(defectCode.id, target))
        .returning({ id: defectCode.id })
    : await tx
        .insert(defectCode)
        .values({ workspaceId: actor.workspaceId, ...input })
        .returning({ id: defectCode.id });
  if (!saved.length) throw new Refusal("not_found");
  await record(tx, actor, "defect_code.save", input.code, { name: input.name });
}

export async function archiveDefectCode(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [archived] = await tx
    .update(defectCode)
    .set({ archivedAt: new Date() })
    .where(and(eq(defectCode.id, id), isNull(defectCode.archivedAt)))
    .returning({ code: defectCode.code });
  if (!archived) throw new Refusal("not_found");
  await record(tx, actor, "defect_code.archive", archived.code);
}
