import "server-only";
import { sql } from "drizzle-orm";
import { rows, type Tx } from "../db/client";
import type { ItemKind, OrderStatus, StepKind, UnitStatus } from "../db/schema";

export type OrderRow = {
  id: string;
  code: string;
  itemCode: string;
  itemName: string;
  lineCode: string;
  qty: number;
  completed: number;
  scrapped: number;
  dueDate: string;
  status: OrderStatus;
};

export const ORDER_FILTERS = {
  open: ["released"],
  draft: ["draft"],
  done: ["completed", "closed"],
  all: ["draft", "released", "completed", "closed"],
} as const satisfies Record<string, OrderStatus[]>;
export type OrderFilter = keyof typeof ORDER_FILTERS;

export function listOrders(tx: Tx, filter: OrderFilter, limit = 200): Promise<OrderRow[]> {
  return rows<OrderRow>(
    tx,
    sql`
    select o.id, o.code, i.code as "itemCode", i.name as "itemName", l.code as "lineCode", o.qty, o.due_date as "dueDate", o.status,
      (select count(*)::int from unit u where u.work_order_id = o.id and u.status = 'completed') as completed,
      (select count(*)::int from unit u where u.work_order_id = o.id and u.status = 'scrapped') as scrapped
    from work_order o join item i on i.id = o.item_id join line l on l.id = o.line_id
    where o.status in ${[...ORDER_FILTERS[filter]]}
    order by (o.status in ('draft', 'released')) desc, case when o.status in ('draft', 'released') then o.due_date end, o.code desc
    limit ${limit}`,
  );
}

export type OrderHead = {
  id: string;
  code: string;
  status: OrderStatus;
  itemId: string;
  itemCode: string;
  itemName: string;
  lineId: string;
  lineCode: string;
  lineName: string;
  qty: number;
  dueDate: string;
  bomVersion: number | null;
  routingVersion: number | null;
  reworkLimit: number | null;
  createdAt: string;
  releasedAt: string | null;
  completedAt: string | null;
  closedAt: string | null;
};

export async function orderHead(tx: Tx, code: string): Promise<OrderHead | null> {
  const [found] = await rows<OrderHead>(
    tx,
    sql`
    select o.id, o.code, o.status, o.item_id as "itemId", i.code as "itemCode", i.name as "itemName", o.line_id as "lineId",
      l.code as "lineCode", l.name as "lineName", o.qty, o.due_date as "dueDate", o.bom_version as "bomVersion",
      o.routing_version as "routingVersion", o.rework_limit as "reworkLimit", o.created_at as "createdAt",
      o.released_at as "releasedAt", o.completed_at as "completedAt", o.closed_at as "closedAt"
    from work_order o join item i on i.id = o.item_id join line l on l.id = o.line_id where o.code = ${code}`,
  );
  return found ?? null;
}

export type FrozenStep = { seq: number; name: string; kind: StepKind; stations: string[]; waiting: number };
export type FrozenMaterial = {
  itemCode: string;
  itemName: string;
  unit: string;
  qtyRequired: string;
  used: string | null;
  stepName: string | null;
};

export async function releasedOrder(tx: Tx, orderId: string) {
  const steps = await rows<FrozenStep>(
    tx,
    sql`
    select s.seq, s.name, s.kind,
      (select json_agg(st.code order by st.code) from work_order_step_station x join station st on st.id = x.station_id
        where x.work_order_id = s.work_order_id and x.seq = s.seq) as stations,
      (select count(*)::int from unit u where u.work_order_id = s.work_order_id and u.next_seq = s.seq and u.status in ('waiting', 'in_process')) as waiting
    from work_order_step s where s.work_order_id = ${orderId} order by s.seq`,
  );
  const materials = await rows<FrozenMaterial>(
    tx,
    sql`
    select m.item_code as "itemCode", m.item_name as "itemName", m.unit, m.qty_required::float8::text as "qtyRequired", s.name as "stepName",
      case when m.step_seq is null then null else coalesce((select sum(um.qty) from unit_material um join unit u on u.id = um.unit_id
        where u.work_order_id = m.work_order_id and um.item_id = m.item_id), 0)::float8::text end as used
    from work_order_material m left join work_order_step s on s.work_order_id = m.work_order_id and s.seq = m.step_seq
    where m.work_order_id = ${orderId} order by m.step_seq nulls last, m.item_code`,
  );
  const counts = await rows<{ status: UnitStatus; n: number }>(
    tx,
    sql`select status, count(*)::int as n from unit where work_order_id = ${orderId} group by status`,
  );
  return {
    steps,
    materials,
    counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Partial<Record<UnitStatus, number>>,
  };
}

export type UnitRow = {
  serial: string;
  status: UnitStatus;
  stepName: string | null;
  reworkCount: number;
  finishedAt: string | null;
};

export function listUnits(
  tx: Tx,
  orderId: string,
  { status, limit, offset }: { status: UnitStatus | null; limit: number; offset: number },
): Promise<UnitRow[]> {
  return rows<UnitRow>(
    tx,
    sql`
    select u.serial, u.status, s.name as "stepName", u.rework_count as "reworkCount", u.finished_at as "finishedAt"
    from unit u left join work_order_step s on s.work_order_id = u.work_order_id and s.seq = u.next_seq
    where u.work_order_id = ${orderId} and (${status}::text is null or u.status = ${status})
    order by u.number limit ${limit} offset ${offset}`,
  );
}

export type ItemRow = {
  id: string;
  code: string;
  name: string;
  kind: ItemKind;
  unit: string;
  roundingStep: string;
  reworkLimit: number;
  bomVersion: number | null;
  routeLines: string[];
};

const ITEM = sql`
  select i.id, i.code, i.name, i.kind, i.unit, i.rounding_step::float8::text as "roundingStep", i.rework_limit as "reworkLimit",
    i.archived_at is not null as archived,
    (select b.version from bom b where b.item_id = i.id and b.status = 'active') as "bomVersion",
    coalesce((select json_agg(l.code order by l.code) from routing r join line l on l.id = r.line_id
      where r.item_id = i.id and r.status = 'active' and l.archived_at is null), '[]') as "routeLines"
  from item i`;

export function listItems(tx: Tx, kind?: ItemKind): Promise<ItemRow[]> {
  return rows<ItemRow>(
    tx,
    sql`${ITEM} where i.archived_at is null and (${kind ?? null}::text is null or i.kind = ${kind ?? null}) order by i.code`,
  );
}

export async function itemByCode(tx: Tx, code: string): Promise<(ItemRow & { archived: boolean }) | null> {
  const [found] = await rows<ItemRow & { archived: boolean }>(tx, sql`${ITEM} where i.code = ${code}`);
  return found ?? null;
}

export type BomRow = {
  componentId: string;
  code: string;
  name: string;
  unit: string;
  kind: ItemKind;
  qtyPer: string;
  scrapPct: string;
};

export function bomLines(tx: Tx, itemId: string): Promise<BomRow[]> {
  return rows<BomRow>(
    tx,
    sql`
    select l.component_id as "componentId", i.code, i.name, i.unit, i.kind, l.qty_per::float8::text as "qtyPer", l.scrap_pct::float8::text as "scrapPct"
    from bom b join bom_line l on l.bom_id = b.id join item i on i.id = l.component_id
    where b.item_id = ${itemId} and b.status = 'active' order by l.position`,
  );
}

export function usedIn(tx: Tx, itemId: string): Promise<{ code: string; name: string }[]> {
  return rows(
    tx,
    sql`
    select p.code, p.name from bom_line l join bom b on b.id = l.bom_id and b.status = 'active' join item p on p.id = b.item_id
    where l.component_id = ${itemId} and p.archived_at is null order by p.code`,
  );
}

export type LotRow = {
  code: string;
  itemCode: string;
  itemName: string;
  unit: string;
  supplier: string;
  qtyReceived: string;
  used: string;
  receivedAt: string;
  blocked: boolean;
};

export function listLots(tx: Tx, itemId?: string): Promise<LotRow[]> {
  return rows<LotRow>(
    tx,
    sql`
    select l.code, i.code as "itemCode", i.name as "itemName", i.unit, l.supplier, l.qty_received::float8::text as "qtyReceived",
      coalesce((select sum(m.qty) from unit_material m where m.lot_id = l.id), 0)::float8::text as used,
      l.received_at as "receivedAt", l.blocked_at is not null as blocked
    from lot l join item i on i.id = l.item_id where (${itemId ?? null}::uuid is null or l.item_id = ${itemId ?? null})
    order by l.blocked_at is null, l.received_at desc, l.code limit 500`,
  );
}

export type DeviceRow = { id: string; name: string; seenAt: string | null; online: boolean };
export type StationRow = {
  id: string;
  code: string;
  name: string;
  order: string | null;
  devices: DeviceRow[];
};
export type LineRow = {
  id: string;
  code: string;
  name: string;
  shiftTarget: number;
  stallMinutes: number;
  stations: StationRow[];
  boards: DeviceRow[];
};

const DEVICE = sql`json_build_object('id', t.id, 'name', t.name, 'seenAt', t.last_seen_at,
  'online', t.last_seen_at > now() - interval '60 seconds')`;

export function listLines(tx: Tx): Promise<LineRow[]> {
  return rows<LineRow>(
    tx,
    sql`
    select l.id, l.code, l.name, l.shift_target as "shiftTarget", l.stall_minutes as "stallMinutes",
      coalesce((select json_agg(json_build_object('id', s.id, 'code', s.code, 'name', s.name,
          'order', (select o.code from work_order o where o.id = s.current_order_id and o.status = 'released'),
          'devices', coalesce((select json_agg(${DEVICE} order by t.last_seen_at desc) from terminal t
            where t.station_id = s.id and t.revoked_at is null), '[]')) order by s.code)
        from station s where s.line_id = l.id and s.archived_at is null), '[]') as stations,
      coalesce((select json_agg(${DEVICE} order by t.last_seen_at desc) from terminal t
        where t.line_id = l.id and t.kind = 'board' and t.revoked_at is null), '[]') as boards
    from line l where l.archived_at is null order by l.code`,
  );
}

export type RepairRow = {
  serial: string;
  itemCode: string;
  itemName: string;
  reworkCount: number;
  reworkLimit: number;
  defectCode: string;
  defectName: string;
  failedSeq: number;
  foundAt: string;
  station: string | null;
  member: string | null;
  note: string | null;
  steps: { seq: number; name: string; kind: StepKind }[];
};

export function listRepairs(tx: Tx): Promise<RepairRow[]> {
  return rows<RepairRow>(
    tx,
    sql`
    select u.serial, i.code as "itemCode", i.name as "itemName", u.rework_count as "reworkCount", o.rework_limit as "reworkLimit",
      c.code as "defectCode", c.name as "defectName", d.step_seq as "failedSeq", d.found_at as "foundAt", s.code as station, m.name as member, e.note,
      (select json_agg(json_build_object('seq', w.seq, 'name', w.name, 'kind', w.kind) order by w.seq) from work_order_step w where w.work_order_id = o.id) as steps
    from unit u join work_order o on o.id = u.work_order_id join item i on i.id = o.item_id
    join defect d on d.unit_id = u.id and d.resolution = 'open' join defect_code c on c.id = d.defect_code_id
    join unit_event e on e.id = d.unit_event_id left join station s on s.id = e.station_id left join member m on m.id = e.member_id
    where u.status = 'in_repair' order by d.found_at limit 200`,
  );
}

export type AuditRow = {
  id: string;
  action: string;
  subject: string;
  detail: Record<string, unknown>;
  at: string;
  member: string | null;
};

export function listAudit(tx: Tx, limit: number, offset: number): Promise<AuditRow[]> {
  return rows<AuditRow>(
    tx,
    sql`
    select a.id, a.action, a.subject, a.detail, a.at, m.name as member from audit_log a left join member m on m.id = a.member_id
    order by a.at desc, a.id desc limit ${limit} offset ${offset}`,
  );
}

export async function openCounts(tx: Tx): Promise<{ repairs: number; blockedLots: number }> {
  const [found] = await rows<{ repairs: number; blockedLots: number }>(
    tx,
    sql`
    select (select count(*)::int from unit where status = 'in_repair') as repairs,
      (select count(*)::int from lot where blocked_at is not null) as "blockedLots"`,
  );
  return found!;
}
