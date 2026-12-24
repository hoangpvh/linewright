import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { SampleLabel, StationOrder, StationState } from "@/terminal/protocol";
import { inWorkspace, rows, type Tx } from "../db/client";
import { defectCode, member, terminal } from "../db/schema";
import { noteSeen } from "./floor";
import { shiftNow } from "./shift-window";

/** Everything a station needs to work, including through a network loss. */
export function stationState(workspaceId: string, terminalId: string): Promise<StationState> {
  return inWorkspace(workspaceId, async (tx) => {
    const now = new Date();
    const [device] = await tx
      .select({ stationId: terminal.stationId, lastSeq: terminal.lastSeq })
      .from(terminal)
      .where(eq(terminal.id, terminalId));
    const stationId = device!.stationId!;
    const [place] = await rows<{
      workspaceName: string;
      timezone: string;
      isDemo: boolean;
      lineCode: string;
      lineName: string;
      stationCode: string;
      stationName: string;
      currentOrder: string | null;
    }>(
      tx,
      sql`
      select w.name as "workspaceName", w.timezone, w.is_demo as "isDemo", l.code as "lineCode", l.name as "lineName",
        s.code as "stationCode", s.name as "stationName", o.code as "currentOrder"
      from station s join line l on l.id = s.line_id join workspace w on w.id = s.workspace_id
      left join work_order o on o.id = s.current_order_id and o.status = 'released'
      where s.id = ${stationId}`,
    );

    const orders = await rows<StationOrder>(
      tx,
      sql`
      select o.code, i.code as "itemCode", i.name as "itemName", o.qty,
        (select count(*)::int from unit u where u.work_order_id = o.id and u.status = 'completed') as completed,
        (select json_agg(json_build_object(
            'seq', s.seq, 'name', s.name, 'kind', s.kind,
            'here', exists (select 1 from work_order_step_station x where x.work_order_id = o.id and x.seq = s.seq and x.station_id = ${stationId}),
            'waiting', (select count(*)::int from unit u where u.work_order_id = o.id and u.next_seq = s.seq and u.status in ('waiting', 'in_process')),
            'stations', (select json_agg(st.code order by st.code) from work_order_step_station x join station st on st.id = x.station_id
              where x.work_order_id = o.id and x.seq = s.seq)
          ) order by s.seq) from work_order_step s where s.work_order_id = o.id) as route,
        coalesce((select json_agg(json_build_object('itemCode', m.item_code, 'itemName', m.item_name) order by m.item_code)
          from work_order_material m join work_order_step_station x on x.work_order_id = m.work_order_id and x.seq = m.step_seq
          where m.work_order_id = o.id and x.station_id = ${stationId}), '[]') as materials
      from work_order o join item i on i.id = o.item_id
      where o.status = 'released'
        and exists (select 1 from work_order_step_station x where x.work_order_id = o.id and x.station_id = ${stationId})
      order by o.due_date, o.code`,
    );

    const loaded = await rows<StationState["loaded"][number]>(
      tx,
      sql`
      select i.code as "itemCode", l.code as "lotCode", l.blocked_at is not null as blocked, i.unit,
        l.qty_received::float8::text as received,
        coalesce((select sum(m.qty) from unit_material m where m.lot_id = l.id), 0)::float8::text as used
      from station_lot sl join lot l on l.id = sl.lot_id join item i on i.id = sl.item_id
      where sl.station_id = ${stationId} order by i.code`,
    );
    const operators = await tx
      .select({ id: member.id, name: member.name, badge: member.badgeCode })
      .from(member)
      .where(eq(member.active, true))
      .orderBy(member.name);
    const defects = await tx
      .select({ code: defectCode.code, name: defectCode.name })
      .from(defectCode)
      .where(and(isNull(defectCode.archivedAt)))
      .orderBy(defectCode.code);
    const { window } = await shiftNow(tx, now);
    const [done] = window
      ? await rows<{ n: number }>(
          tx,
          sql`
          select count(*)::int as n from unit_event
          where station_id = ${stationId} and kind = 'pass' and at >= ${window.start} and at < ${window.end}`,
        )
      : [{ n: 0 }];

    await noteSeen(tx, terminalId, now);

    const p = place!;
    return {
      serverTime: new Date().toISOString(),
      lastSeq: device!.lastSeq,
      workspace: { name: p.workspaceName, timezone: p.timezone, isDemo: p.isDemo },
      line: { code: p.lineCode, name: p.lineName },
      station: { code: p.stationCode, name: p.stationName },
      currentOrder: p.currentOrder,
      orders,
      loaded,
      operators,
      defects,
      doneThisShift: done?.n ?? 0,
      shiftEndsAt: window?.running ? window.end.toISOString() : null,
      samples: p.isDemo && p.currentOrder ? await sampleLabels(tx, stationId, p.currentOrder) : [],
    };
  });
}

/**
 * Labels that a visitor of a demo can tap instead of scan: two that fit, one that skipped a step, one done already.
 * Simulated operators take the oldest unit first, so the visitor is offered the newest.
 */
async function sampleLabels(tx: Tx, stationId: string, orderCode: string): Promise<SampleLabel[]> {
  return rows<SampleLabel>(
    tx,
    sql`
    with here as (
      select o.id as order_id, min(x.seq) as seq from work_order o
      join work_order_step_station x on x.work_order_id = o.id and x.station_id = ${stationId}
      where o.code = ${orderCode} group by o.id
    )
    (select u.serial, 'ready' as kind from unit u join here h on u.work_order_id = h.order_id
      where u.next_seq = h.seq and u.status in ('waiting', 'in_process') order by u.status = 'waiting', case when u.status = 'waiting' then u.number else -u.number end limit 2)
    union all
    (select u.serial, 'early' from unit u join here h on u.work_order_id = h.order_id
      where u.next_seq < h.seq and u.status in ('waiting', 'in_process') order by u.serial desc limit 1)
    union all
    (select u.serial, 'done' from unit u join here h on u.work_order_id = h.order_id
      where (u.next_seq > h.seq and u.status = 'in_process') or u.status = 'completed'
      order by u.status = 'completed', u.serial desc limit 1)`,
  );
}
