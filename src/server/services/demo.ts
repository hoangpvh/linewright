import "server-only";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { eq, inArray, sql } from "drizzle-orm";
import { type SimulatedStep, simulateLine, withUnitInRepair } from "@/domain/line-simulation";
import { expectedOutput } from "@/domain/shift";
import type { Locale } from "@/i18n/locales";
import type { Actor } from "../audit";
import { inWorkspace, rows, type Tx } from "../db/client";
import {
  defect,
  defectCode,
  line,
  lot,
  member,
  type Role,
  shift,
  station,
  stationLot,
  terminal,
  unitEvent,
  unitMaterial,
  workOrder,
} from "../db/schema";
import { log } from "../log";
import { hashToken, randomToken } from "../secrets";
import { type Example, loadExample } from "./example";
import { createOrder, loadRoute, releaseOrder } from "./orders";
import { receiveScans } from "./scanning";
import { shiftNow } from "./shift-window";
import { badge, type CreatedWorkspace, createWorkspace } from "./workspaces";

export const DEMO_HOURS = 24;
const HOUR = 3_600_000;
const SHIFT_HOURS = 8;
const HOURS_INTO_SHIFT = 5;
const CHUNK = 1000;

const NAMES: Record<Locale, { workshop: string; visitor: string; shift: string; tablet: string }> = {
  en: {
    workshop: "Demo workshop",
    visitor: "You (demo visitor)",
    shift: "Shift",
    tablet: "Simulated tablet",
  },
  vi: {
    workshop: "Xưởng demo",
    visitor: "Bạn (khách dùng thử)",
    shift: "Ca",
    tablet: "Máy tính bảng mô phỏng",
  },
};
const PEOPLE: [name: string, role: Role][] = [
  ["Thảo Bùi", "planner"],
  ["Minh Đỗ", "line_leader"],
  ["An Nguyễn", "operator"],
  ["Bình Trần", "operator"],
  ["Chi Lê", "operator"],
  ["Dũng Phạm", "operator"],
  ["Hà Võ", "operator"],
];
const DEFECT_AT: Record<"process" | "inspect", string[]> = {
  process: ["SOLDER", "MISSING", "WRONG", "DAMAGE"],
  inspect: ["FUNCTION", "FUNCTION", "NOPOWER", "SOLDER"],
};

const pick = <T>(list: readonly T[], random: () => number): T => list[Math.floor(random() * list.length)]!;

async function insertChunks<T>(all: T[], insert: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < all.length; i += CHUNK) await insert(all.slice(i, i + CHUNK));
}

/** Three shifts around the clock, placed so that the current one is well under way for the visitor. */
function shiftsAround(now: Date, timezone: string, name: string) {
  const hour = Number(
    new Intl.DateTimeFormat("en", { timeZone: timezone, hour: "2-digit", hourCycle: "h23" }).format(now),
  );
  return [0, 1, 2].map((i) => {
    const start = (hour - HOURS_INTO_SHIFT + 24 + i * SHIFT_HOURS) % 24;
    return {
      name: `${name} ${"ABC"[i]}`,
      startMinute: start * 60,
      endMinute: ((start + SHIFT_HOURS) % 24) * 60,
      breakStartMinute: ((start + 3) % 24) * 60,
      breakMinutes: 30,
    };
  });
}

type Produce = {
  example: Example;
  qty: number;
  from: number;
  until: number;
  breaks: { start: number; end: number }[];
  dueInDays: number;
  capacitorLot: string;
  staff: { operators: string[]; leader: string };
  random: () => number;
};

/** Releases an order through the normal service and fills in the scans of the hours that never happened. */
async function produce(tx: Tx, actor: Actor, timezone: string, plan: Produce) {
  const { example, random } = plan;
  const dueDate = new Date(Date.now() + plan.dueInDays * 24 * HOUR).toISOString().slice(0, 10);
  const code = await createOrder(tx, actor, timezone, {
    itemId: example.productId,
    lineId: example.lineId,
    qty: plan.qty,
    dueDate,
  });
  await releaseOrder(tx, actor, code);
  const [order] = await tx.select().from(workOrder).where(eq(workOrder.code, code));
  const releasedAt = new Date(plan.from - HOUR / 2);
  await tx.update(workOrder).set({ releasedAt, createdAt: releasedAt }).where(eq(workOrder.id, order!.id));

  const route = await loadRoute(tx, example.productId, example.lineId);
  const steps: SimulatedStep[] = route!.steps.map((s) => ({ ...s, stationIds: s.stations.map((x) => x.id) }));
  const played = simulateLine({ ...plan, steps });
  const { units, events } = Number.isFinite(plan.until) ? withUnitInRepair(played, steps) : played;

  const owner = { workspaceId: actor.workspaceId, lineId: example.lineId };
  const ids = await rows<{ id: string; number: number }>(
    tx,
    sql`select id, number from unit where work_order_id = ${order!.id}`,
  );
  const unitId = new Map(ids.map((u) => [u.number, u.id]));
  const defectCodes = new Map((await tx.select().from(defectCode)).map((d) => [d.code, d.id]));
  const kindOf = new Map(steps.map((s) => [s.seq, s.kind]));
  const operatorOf = new Map(
    Object.values(example.stations).map((id, i) => [
      id,
      plan.staff.operators[i % plan.staff.operators.length]!,
    ]),
  );

  const eventRows = events.map((e) => ({
    ...owner,
    id: randomUUID(),
    unitId: unitId.get(e.number)!,
    workOrderId: order!.id,
    kind: e.kind,
    stepSeq: e.seq,
    stationId: e.stationId,
    attempt: e.attempt,
    memberId: e.stationId ? operatorOf.get(e.stationId)! : plan.staff.leader,
    at: new Date(e.at),
    recordedAt: new Date(e.at),
  }));
  await insertChunks(eventRows, (chunk) => tx.insert(unitEvent).values(chunk));

  const touched = units.filter((u) => u.startedAt !== null);
  await insertChunks(touched, (chunk) =>
    tx.execute(sql`
      update unit set status = x.status, next_seq = x."nextSeq", rework_count = x."reworkCount", had_defect = x."hadDefect",
        started_at = to_timestamp(x."startedAt" / 1000.0), finished_at = to_timestamp(x."finishedAt" / 1000.0)
      from jsonb_to_recordset(${JSON.stringify(chunk)}::jsonb)
        as x(number int, status text, "nextSeq" int, "reworkCount" int, "hadDefect" boolean, "startedAt" float8, "finishedAt" float8)
      where unit.work_order_id = ${order!.id} and unit.number = x.number`),
  );

  const failures = eventRows.filter((e) => e.kind === "fail");
  const defectRows = failures.map((failure) => {
    const decision = eventRows.find(
      (e) => e.unitId === failure.unitId && e.at > failure.at && (e.kind === "rework" || e.kind === "scrap"),
    );
    return {
      ...owner,
      unitId: failure.unitId,
      defectCodeId: defectCodes.get(pick(DEFECT_AT[kindOf.get(failure.stepSeq)!], random))!,
      unitEventId: failure.id,
      stepSeq: failure.stepSeq,
      foundAt: failure.at,
      resolution: !decision
        ? ("open" as const)
        : decision.kind === "scrap"
          ? ("scrapped" as const)
          : ("reworked" as const),
      returnSeq: decision?.kind === "rework" ? decision.stepSeq : null,
      resolvedBy: decision ? plan.staff.leader : null,
      resolvedAt: decision?.at ?? null,
    };
  });
  if (defectRows.length) await tx.insert(defect).values(defectRows);

  const materials = await rows<{ itemId: string; seq: number; qty: string }>(
    tx,
    sql`
    select item_id as "itemId", step_seq as seq, qty_per_unit::text as qty from work_order_material
    where work_order_id = ${order!.id} and step_seq is not null`,
  );
  const lots = await tx.select().from(lot);
  const lotOf = (itemId: string) =>
    lots.find(
      (l) => l.itemId === itemId && (itemId !== example.items["CAP-470"] || l.code === plan.capacitorLot),
    )!;
  const used = eventRows
    .filter((e) => e.kind === "pass")
    .flatMap((e) =>
      materials
        .filter((m) => m.seq === e.stepSeq)
        .map((m) => ({
          workspaceId: actor.workspaceId,
          unitId: e.unitId,
          lotId: lotOf(m.itemId).id,
          itemId: m.itemId,
          stepSeq: m.seq,
          stationId: e.stationId!,
          qty: m.qty,
          at: e.at,
        })),
    );
  await insertChunks(used, (chunk) => tx.insert(unitMaterial).values(chunk).onConflictDoNothing());

  const lastAt = Math.max(...events.map((e) => e.at));
  const done = units.every((u) => u.finishedAt !== null);
  if (done) {
    await tx
      .update(workOrder)
      .set({ status: "completed", completedAt: new Date(lastAt) })
      .where(eq(workOrder.id, order!.id));
  }
  return { id: order!.id, code, materials: materials.map((m) => ({ ...m, lotId: lotOf(m.itemId).id })) };
}

/** A workshop with made-up people, orders and scans that belongs to one visitor and is deleted after a day. */
export async function createDemo(
  userId: string,
  locale: Locale,
  timezone: string,
  random: () => number = Math.random,
): Promise<CreatedWorkspace & { lineId: string }> {
  const names = NAMES[locale];
  const now = new Date();
  const created = await createWorkspace({
    name: names.workshop,
    timezone,
    locale,
    owner: { userId, name: names.visitor },
    demoUntil: new Date(now.getTime() + DEMO_HOURS * HOUR),
  });
  const actor: Actor = { workspaceId: created.id, memberId: created.memberId };

  const { example, stations, finished } = await inWorkspace(created.id, async (tx) => {
    await tx.delete(shift);
    await tx
      .insert(shift)
      .values(shiftsAround(now, timezone, names.shift).map((s) => ({ workspaceId: created.id, ...s })));
    const people = await tx
      .insert(member)
      .values(
        PEOPLE.map(([name, role]) => ({
          workspaceId: created.id,
          name,
          role,
          badgeCode: badge(role === "operator" ? "OP" : "ST"),
        })),
      )
      .returning({ id: member.id, role: member.role });
    const staff = {
      operators: people.filter((p) => p.role === "operator").map((p) => p.id),
      leader: people.find((p) => p.role === "line_leader")!.id,
    };
    const example = await loadExample(tx, actor, locale);
    await tx.update(lot).set({ receivedAt: new Date(now.getTime() - 3 * 24 * HOUR) });
    const { window } = await shiftNow(tx, now);
    const start = window!.start.getTime();
    const common = { example, staff, random };
    const finished = await produce(tx, actor, timezone, {
      ...common,
      qty: 160,
      from: start - 7.5 * HOUR,
      until: Number.POSITIVE_INFINITY,
      breaks: [],
      dueInDays: 0,
      capacitorLot: "CAP-6K15",
    });
    const running = await produce(tx, actor, timezone, {
      ...common,
      qty: 600,
      from: start,
      until: now.getTime() - 5_000,
      breaks: [{ start: window!.breakStart!.getTime(), end: window!.breakEnd!.getTime() }],
      dueInDays: 2,
      capacitorLot: "CAP-6L02",
    });
    await createOrder(tx, actor, timezone, {
      itemId: example.productId,
      lineId: example.lineId,
      qty: 200,
      dueDate: new Date(now.getTime() + 5 * 24 * HOUR).toISOString().slice(0, 10),
    });

    const stationIds = Object.values(example.stations);
    await tx.update(station).set({ currentOrderId: running.id }).where(inArray(station.id, stationIds));
    const route = await loadRoute(tx, example.productId, example.lineId);
    const loaded = running.materials.flatMap((m) =>
      route!.steps
        .find((s) => s.seq === m.seq)!
        .stations.map((s) => ({
          workspaceId: created.id,
          stationId: s.id,
          itemId: m.itemId,
          lotId: m.lotId,
          loadedAt: window!.start,
          loadedBy: staff.leader,
        })),
    );
    await tx.insert(stationLot).values(loaded);
    const stations = await tx
      .insert(terminal)
      .values(
        stationIds.map((stationId) => ({
          workspaceId: created.id,
          kind: "station" as const,
          lineId: example.lineId,
          stationId,
          name: names.tablet,
          tokenHash: hashToken(randomToken()),
          lastSeenAt: now,
        })),
      )
      .returning({ id: terminal.id, stationId: terminal.stationId });
    return { example, stations: { list: stations, operator: staff.operators[4]! }, finished };
  });

  const packing = stations.list.find((t) => t.stationId === example.stations["PAK-1"])!;
  await receiveScans(created.id, packing.id, [
    {
      id: randomUUID(),
      seq: 1,
      type: "pass",
      code: `${finished.code}-0042`,
      defectCode: null,
      operatorId: stations.operator,
      occurredAt: new Date(now.getTime() - 12 * 60_000),
      unattended: true,
    },
  ]);
  return { ...created, lineId: example.lineId };
}

// ---------------------------------------------------------------- simulated operators

const TAKEN_OVER_SECONDS = 90;
const MAX_ON_LINE = 14;
const MAX_IN_REPAIR = 6;
const UNITS_FOR_VISITOR = 4;
const CATCH_UP_BELOW = 3;

type Candidate = {
  terminalId: string;
  lastSeq: number;
  serial: string;
  seq: number;
  kind: "process" | "inspect";
  first: boolean;
};

type Step = {
  scanned: string | null;
  /** Milliseconds until the next scan should follow. */
  wait: number;
  /** A visitor at a station has too few units in front of them. */
  visitorWaits: boolean;
};

/**
 * One scan by one simulated operator, through the same service that real tablets use. Stations that the visitor
 * opened on a device of their own are left to them. With "onlyIfDue" nothing happens before the last pause is over,
 * so that several viewers on several servers do not speed the line up.
 */
export async function simulateScan(
  workspaceId: string,
  lineId: string,
  random: () => number = Math.random,
  onlyIfDue = false,
): Promise<Step> {
  const { candidates, visitors, operators, defects, inRepair, onLine, gap, quiet } = await inWorkspace(
    workspaceId,
    async (tx) => {
      await touchSimulatedTablets(tx, lineId);
      const [last] = await rows<{ quiet: number | null }>(
        tx,
        sql`
      select (extract(epoch from now() - max(e.received_at)) * 1000)::int as quiet
      from terminal t join scan_event e on e.terminal_id = t.id and e.seq = t.last_seq
      where t.line_id = ${lineId} and t.paired_by is null and t.revoked_at is null`,
      );
      const candidates = await rows<Candidate>(
        tx,
        sql`
      select t.id as "terminalId", t.last_seq::int as "lastSeq", u.serial, x.seq, ws.kind, u.status = 'waiting' as first
      from terminal t join station s on s.id = t.station_id
      join work_order o on o.id = s.current_order_id and o.status = 'released'
      join work_order_step_station x on x.work_order_id = o.id and x.station_id = s.id
      join work_order_step ws on ws.work_order_id = o.id and ws.seq = x.seq
      join lateral (select serial, status from unit where work_order_id = o.id and next_seq = x.seq and status in ('waiting', 'in_process')
        order by number limit 1) u on true
      where t.line_id = ${lineId} and t.paired_by is null and t.revoked_at is null
        and not exists (select 1 from terminal own where own.station_id = s.id and own.paired_by is not null and own.revoked_at is null
          and own.last_seen_at > now() - make_interval(secs => ${TAKEN_OVER_SECONDS}))`,
      );
      const visitors = await rows<VisitorStep>(
        tx,
        sql`
      select x.seq, count(u.id)::int as waiting
      from (select distinct station_id from terminal where line_id = ${lineId} and paired_by is not null and revoked_at is null
        and station_id is not null and last_seen_at > now() - make_interval(secs => ${TAKEN_OVER_SECONDS})) own
      join station s on s.id = own.station_id
      join work_order_step_station x on x.work_order_id = s.current_order_id and x.station_id = s.id
      left join unit u on u.work_order_id = s.current_order_id and u.next_seq = x.seq and u.status = 'in_process'
      group by x.seq`,
      );
      const [counts] = await rows<{ inRepair: number; onLine: number }>(
        tx,
        sql`
      select count(*) filter (where status = 'in_repair')::int as "inRepair", count(*) filter (where status = 'in_process')::int as "onLine"
      from unit where line_id = ${lineId} and finished_at is null`,
      );
      const operators = await tx.select({ id: member.id }).from(member).where(eq(member.role, "operator"));
      const defects = await tx.select({ code: defectCode.code }).from(defectCode);
      const [place] = await tx.select({ target: line.shiftTarget }).from(line).where(eq(line.id, lineId));
      const now = new Date();
      const { window } = await shiftNow(tx, now);
      const [output] = window
        ? await rows<{ n: number }>(
            tx,
            sql`select count(*)::int as n from unit where line_id = ${lineId} and status = 'completed' and finished_at >= ${window.start}`,
          )
        : [];
      const gap = window && place ? (output?.n ?? 0) - expectedOutput(window, place.target, now) : -1;
      return { candidates, visitors, operators, defects, ...counts!, gap, quiet: last!.quiet };
    },
  );
  const { open, hurry } = leaveWorkForVisitors(candidates, visitors);
  const startable = open.filter((c) => !c.first || onLine < MAX_ON_LINE);
  const pace = PAUSE_MS[hurry || gap < -CATCH_UP_BELOW ? "hurry" : gap >= 0 ? "slow" : "normal"];
  const wait = pace * (0.7 + random() * 0.6);
  if (onlyIfDue && quiet !== null && quiet < pace * 0.7)
    return { scanned: null, wait: wait - quiet, visitorWaits: hurry };
  if (!startable.length || !operators.length) return { scanned: null, wait, visitorWaits: false };
  const chosen = pick(startable, random);
  const fails =
    chosen.kind === "inspect" && inRepair < MAX_IN_REPAIR && defects.length > 0 && random() < 0.04;
  await receiveScans(workspaceId, chosen.terminalId, [
    {
      id: randomUUID(),
      seq: chosen.lastSeq + 1,
      type: fails ? "fail" : "pass",
      code: chosen.serial,
      defectCode: fails ? pick(defects, random).code : null,
      operatorId: pick(operators, random).id,
      occurredAt: new Date(),
      unattended: false,
    },
  ]);
  return { scanned: chosen.serial, wait, visitorWaits: hurry };
}

type VisitorStep = { seq: number; waiting: number };

/** A visitor at a station must not run out of units: those before them hurry, those beside them leave some. */
function leaveWorkForVisitors(candidates: Candidate[], visitors: VisitorStep[]) {
  const short = visitors.filter((step) => step.waiting < UNITS_FOR_VISITOR);
  const open = candidates.filter((c) => !short.some((step) => step.seq === c.seq));
  const before = open.filter((c) => short.some((step) => c.seq < step.seq));
  const nearest = Math.max(...before.map((c) => c.seq));
  return before.length
    ? { open: before.filter((c) => c.seq === nearest), hurry: true }
    : { open, hurry: false };
}

const STALE_HOURS = 2;
const FEED_VISITOR_MS = 15_000;
const AFTER_FAILURE_MS = 15_000;
const PAUSE_MS = { hurry: 1200, normal: 3500, slow: 14_000 };

/** For the first look at a demo line that was resting: its simulated tablets are back before the page is drawn. */
export function wakeDemo(workspaceId: string, lineId: string): Promise<unknown> {
  return inWorkspace(workspaceId, (tx) => touchSimulatedTablets(tx, lineId));
}

function touchSimulatedTablets(tx: Tx, lineId: string) {
  return tx.execute(sql`
    update terminal set last_seen_at = now() where line_id = ${lineId} and paired_by is null and revoked_at is null`);
}

/** A line that rested for hours cannot catch up with its shift plan, so the visitor gets a new demo instead. */
export function demoIsStale(workspaceId: string): Promise<boolean> {
  return inWorkspace(workspaceId, async (tx) => {
    const [seen] = await rows<{ stale: boolean }>(
      tx,
      sql`select coalesce(max(last_seen_at) < now() - make_interval(hours => ${STALE_HOURS}), true) as stale from terminal`,
    );
    return seen!.stale;
  });
}

async function nextStep(workspaceId: string, lineId: string): Promise<Omit<Step, "scanned">> {
  try {
    return await simulateScan(workspaceId, lineId, Math.random, true);
  } catch (error) {
    log.error("demo.simulate", error, { line: lineId });
    return { wait: AFTER_FAILURE_MS, visitorWaits: false };
  }
}

const pause = (ms: number, signal?: AbortSignal) => sleep(ms, undefined, { signal }).catch(() => {});

/** The simulated operators work until the signal, so for as long as somebody watches the line. */
export async function runDemo(workspaceId: string, lineId: string, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const { wait } = await nextStep(workspaceId, lineId);
    await pause(wait, signal);
  }
}

/** For a look that is over at once: one scan if it is due, more only while a visitor waits for units. */
export async function advanceDemo(workspaceId: string, lineId: string): Promise<void> {
  const end = Date.now() + FEED_VISITOR_MS;
  let step = await nextStep(workspaceId, lineId);
  while (step.visitorWaits && Date.now() < end) {
    await pause(step.wait);
    step = await nextStep(workspaceId, lineId);
  }
}
