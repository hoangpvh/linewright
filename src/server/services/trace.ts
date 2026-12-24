import "server-only";
import { sql } from "drizzle-orm";
import type { Detail, RejectReason } from "@/domain/scan";
import { rows, type Tx } from "../db/client";
import type { UnitStatus } from "../db/schema";

export type TraceEvent = {
  id: string;
  at: string;
  kind: "pass" | "fail" | "rework" | "scrap" | "void" | "refused" | "held";
  stepName: string | null;
  stepSeq: number | null;
  station: string | null;
  member: string | null;
  attempt: number | null;
  note: string | null;
  defectCode: string | null;
  defectName: string | null;
  late: boolean;
  reason: RejectReason | null;
  detail: Detail;
};

export type UnitTrace = {
  id: string;
  serial: string;
  status: UnitStatus;
  nextSeq: number | null;
  reworkCount: number;
  reworkLimit: number;
  startedAt: string | null;
  finishedAt: string | null;
  orderCode: string;
  orderStatus: string;
  itemCode: string;
  itemName: string;
  lineCode: string;
  bomVersion: number;
  routingVersion: number;
  route: { seq: number; name: string; kind: "process" | "inspect"; stations: string[] }[];
  events: TraceEvent[];
  materials: {
    lotCode: string;
    itemCode: string;
    itemName: string;
    qty: string;
    unit: string;
    stepName: string;
    station: string;
    at: string;
    blocked: boolean;
  }[];
};

export async function traceUnit(tx: Tx, serial: string): Promise<UnitTrace | null> {
  const [head] = await rows<Omit<UnitTrace, "route" | "events" | "materials"> & { orderId: string }>(
    tx,
    sql`
    select u.id, u.serial, u.status, u.next_seq as "nextSeq", u.rework_count as "reworkCount", o.rework_limit as "reworkLimit",
      u.started_at as "startedAt", u.finished_at as "finishedAt", o.id as "orderId", o.code as "orderCode", o.status as "orderStatus",
      i.code as "itemCode", i.name as "itemName", l.code as "lineCode", o.bom_version as "bomVersion", o.routing_version as "routingVersion"
    from unit u join work_order o on o.id = u.work_order_id join item i on i.id = o.item_id join line l on l.id = u.line_id
    where u.serial = ${serial}`,
  );
  if (!head) return null;
  const route = await rows<UnitTrace["route"][number]>(
    tx,
    sql`
    select s.seq, s.name, s.kind, array_agg(st.code order by st.code) as stations
    from work_order_step s join work_order_step_station x on x.work_order_id = s.work_order_id and x.seq = s.seq
    join station st on st.id = x.station_id where s.work_order_id = ${head.orderId} group by s.seq, s.name, s.kind order by s.seq`,
  );
  const events = await rows<TraceEvent>(
    tx,
    sql`
    select e.id, e.at, e.recorded_at as recorded, e.kind, ws.name as "stepName", e.step_seq as "stepSeq", st.code as station,
      m.name as member, e.attempt, e.note, c.code as "defectCode", c.name as "defectName",
      coalesce(se.unattended, false) as late, null as reason, '{}'::jsonb as detail
    from unit_event e
    left join work_order_step ws on ws.work_order_id = e.work_order_id and ws.seq = e.step_seq
    left join station st on st.id = e.station_id left join member m on m.id = e.member_id
    left join scan_event se on se.id = e.scan_event_id
    left join defect d on d.unit_event_id = e.id left join defect_code c on c.id = d.defect_code_id
    where e.unit_id = ${head.id}
    union all
    select s.id, s.occurred_at, s.received_at, case s.outcome when 'held' then 'held' else 'refused' end, null, null, st.code,
      m.name, null, null, null, null, s.unattended, s.reason, s.detail
    from scan_event s join station st on st.id = s.station_id left join member m on m.id = s.operator_id
    where s.unit_id = ${head.id} and s.outcome <> 'accepted'
    order by at, recorded`,
  );
  const materials = await rows<UnitTrace["materials"][number]>(
    tx,
    sql`
    select l.code as "lotCode", i.code as "itemCode", i.name as "itemName", m.qty::float8::text as qty, i.unit,
      ws.name as "stepName", st.code as station, m.at, l.blocked_at is not null as blocked
    from unit_material m join lot l on l.id = m.lot_id join item i on i.id = m.item_id join station st on st.id = m.station_id
    join work_order_step ws on ws.work_order_id = ${head.orderId} and ws.seq = m.step_seq
    where m.unit_id = ${head.id} order by m.at, i.code`,
  );
  const { orderId: _, ...rest } = head;
  return { ...rest, route, events, materials };
}

export type LotTrace = {
  code: string;
  supplier: string;
  qtyReceived: string;
  used: string;
  unit: string;
  receivedAt: string;
  blocked: boolean;
  blockReason: string | null;
  itemCode: string;
  itemName: string;
  total: number;
  byStatus: Partial<Record<UnitStatus, number>>;
  loadedAt: string[];
};

export async function traceLot(tx: Tx, code: string): Promise<(LotTrace & { id: string }) | null> {
  const [head] = await rows<Omit<LotTrace, "byStatus" | "total" | "loadedAt"> & { id: string }>(
    tx,
    sql`
    select l.id, l.code, l.supplier, l.qty_received::float8::text as "qtyReceived", i.unit, l.received_at as "receivedAt",
      l.blocked_at is not null as blocked, l.block_reason as "blockReason", i.code as "itemCode", i.name as "itemName",
      coalesce((select sum(qty) from unit_material where lot_id = l.id), 0)::float8::text as used
    from lot l join item i on i.id = l.item_id where l.code = ${code}`,
  );
  if (!head) return null;
  const statuses = await rows<{ status: UnitStatus; n: number }>(
    tx,
    sql`
    select u.status, count(distinct u.id)::int as n from unit_material m join unit u on u.id = m.unit_id
    where m.lot_id = ${head.id} group by u.status`,
  );
  const loaded = await rows<{ code: string }>(
    tx,
    sql`
    select s.code from station_lot x join station s on s.id = x.station_id where x.lot_id = ${head.id} order by s.code`,
  );
  return {
    ...head,
    total: statuses.reduce((sum, s) => sum + s.n, 0),
    byStatus: Object.fromEntries(statuses.map((s) => [s.status, s.n])),
    loadedAt: loaded.map((l) => l.code),
  };
}

export type LotUnit = {
  serial: string;
  status: UnitStatus;
  orderCode: string;
  itemCode: string;
  station: string;
  at: string;
};

export async function unitsWithLot(
  tx: Tx,
  lotId: string,
  page?: { limit: number; offset: number },
): Promise<LotUnit[]> {
  const slice = page ? sql`limit ${page.limit} offset ${page.offset}` : sql``;
  return rows<LotUnit>(
    tx,
    sql`
    select u.serial, u.status, o.code as "orderCode", i.code as "itemCode", st.code as station, min(m.at) as at
    from unit_material m join unit u on u.id = m.unit_id join work_order o on o.id = u.work_order_id
    join item i on i.id = o.item_id join station st on st.id = m.station_id
    where m.lot_id = ${lotId} group by u.serial, u.status, o.code, i.code, st.code order by u.serial ${slice}`,
  );
}

export type Match = { kind: "unit" | "lot" | "order"; code: string; label: string };

/** Finds what a scanned or half-remembered code could be: serial numbers, material lots and orders. */
export async function search(tx: Tx, text: string): Promise<Match[]> {
  const like = `%${text.replace(/[\\%_]/g, "\\$&")}%`;
  return rows<Match>(
    tx,
    sql`
    (select 'lot' as kind, l.code, i.name as label from lot l join item i on i.id = l.item_id where l.code ilike ${like} order by l.code limit 8)
    union all (select 'order', o.code, i.name from work_order o join item i on i.id = o.item_id where o.code ilike ${like} order by o.code desc limit 8)
    union all (select 'unit', u.serial, u.status from unit u where u.serial ilike ${like} order by u.serial limit 12)`,
  );
}
