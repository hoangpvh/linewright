import "server-only";
import { eq, sql } from "drizzle-orm";
import type { BoardSnapshot, BoardStation } from "@/domain/board";
import { inWorkspace, rows } from "../db/client";
import { line, workspace } from "../db/schema";
import { shiftNow } from "./shift-window";

const HOUR = 3_600_000;

type StationRow = Omit<BoardStation, "lastScanAt" | "terminalSeenAt"> & {
  lastScanAt: string | null;
  terminalSeenAt: string | null;
};

const millis = (value: string | null) => (value ? new Date(value).getTime() : null);

/** The whole picture of a line, computed from the ledger. Null when the line does not exist. */
export function boardSnapshot(workspaceId: string, lineId: string): Promise<BoardSnapshot | null> {
  return inWorkspace(workspaceId, async (tx) => {
    const now = new Date();
    const [place] = await tx.select().from(line).where(eq(line.id, lineId));
    const [shop] = await tx.select({ name: workspace.name, timezone: workspace.timezone }).from(workspace);
    if (!place || !shop) return null;
    const { window } = await shiftNow(tx, now);
    const from = window?.start ?? now;
    const until = window?.end ?? now;

    const [totals] = await rows<
      Pick<BoardSnapshot, "output" | "scrapped" | "finishedClean" | "finished" | "inRepair" | "held">
    >(
      tx,
      sql`
      select count(*) filter (where status = 'completed')::int as output,
        count(*) filter (where status = 'scrapped')::int as scrapped,
        count(*) filter (where status = 'completed' and not had_defect)::int as "finishedClean",
        count(*)::int as finished,
        (select count(*)::int from unit where line_id = ${lineId} and status = 'in_repair') as "inRepair",
        (select count(*)::int from scan_event where line_id = ${lineId} and outcome = 'held') as held
      from unit where line_id = ${lineId} and status in ('completed', 'scrapped') and finished_at >= ${from} and finished_at < ${until}`,
    );
    const perHour = await rows<{ hour: number; output: number }>(
      tx,
      sql`
      select floor(extract(epoch from finished_at - ${from}::timestamptz) / 3600)::int as hour, count(*)::int as output
      from unit where line_id = ${lineId} and status = 'completed' and finished_at >= ${from} and finished_at < ${until}
      group by 1`,
    );
    const defects = await rows<BoardSnapshot["defects"][number]>(
      tx,
      sql`
      select c.code, c.name, count(*)::int as count from defect d join defect_code c on c.id = d.defect_code_id
      where d.line_id = ${lineId} and d.found_at >= ${from} and d.found_at < ${until}
      group by c.code, c.name order by count desc, c.code limit 6`,
    );
    const stations = await rows<StationRow>(
      tx,
      sql`
      select s.id, s.code, s.name, o.code as "order",
        coalesce(e.passed, 0) as passed, coalesce(e.first_tries, 0) as "firstTries", coalesce(e.first_passes, 0) as "firstPasses",
        coalesce(w.waiting, 0) as waiting, coalesce(w.inspects, false) as inspects,
        (select max(at) from unit_event x where x.station_id = s.id) as "lastScanAt",
        (select max(t.last_seen_at) from terminal t where t.station_id = s.id and t.revoked_at is null) as "terminalSeenAt"
      from station s
      left join work_order o on o.id = s.current_order_id and o.status = 'released'
      left join lateral (
        select count(*) filter (where kind = 'pass')::int as passed,
          count(*) filter (where attempt = 1)::int as first_tries,
          count(*) filter (where attempt = 1 and kind = 'pass')::int as first_passes
        from unit_event where station_id = s.id and at >= ${from} and at < ${until}) e on true
      left join lateral (
        select count(u.id)::int as waiting, min(ss.seq) as seq, bool_or(ws.kind = 'inspect') as inspects
        from work_order_step_station ss join work_order wo on wo.id = ss.work_order_id and wo.status = 'released'
        join work_order_step ws on ws.work_order_id = wo.id and ws.seq = ss.seq
        left join unit u on u.work_order_id = wo.id and u.next_seq = ss.seq and u.status in ('waiting', 'in_process')
        where ss.station_id = s.id) w on true
      where s.line_id = ${lineId} and s.archived_at is null
      order by w.seq nulls last, s.code`,
    );
    const orders = await rows<BoardSnapshot["orders"][number]>(
      tx,
      sql`
      select o.code, i.code as "itemCode", i.name as "itemName", o.qty,
        count(u.id) filter (where u.status = 'completed')::int as completed,
        count(u.id) filter (where u.status = 'scrapped')::int as scrapped
      from work_order o join item i on i.id = o.item_id join unit u on u.work_order_id = o.id
      where o.line_id = ${lineId} and o.status = 'released' and exists (select 1 from station s where s.current_order_id = o.id)
      group by o.id, i.id order by o.released_at limit 3`,
    );

    const hours: BoardSnapshot["hours"] = [];
    if (window) {
      const count = Math.ceil((window.end.getTime() - window.start.getTime()) / HOUR);
      for (let hour = 0; hour < count; hour++) {
        hours.push({
          start: window.start.getTime() + hour * HOUR,
          output: perHour.find((p) => p.hour === hour)?.output ?? 0,
        });
      }
    }
    return {
      at: now.getTime(),
      workspace: shop,
      line: { id: place.id, code: place.code, name: place.name, stallMinutes: place.stallMinutes },
      shift: window && {
        name: window.name,
        start: window.start.getTime(),
        end: window.end.getTime(),
        breakStart: window.breakStart?.getTime() ?? null,
        breakEnd: window.breakEnd?.getTime() ?? null,
        target: place.shiftTarget,
      },
      ...totals!,
      hours,
      defects,
      stations: stations.map((s) => ({
        ...s,
        lastScanAt: millis(s.lastScanAt),
        terminalSeenAt: millis(s.terminalSeenAt),
      })),
      orders,
    };
  });
}
