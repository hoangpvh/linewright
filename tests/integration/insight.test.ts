import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";
import type { BoardSnapshot } from "@/domain/board";
import { db, inWorkspace, rows } from "@/server/db/client";
import { user, workspace } from "@/server/db/schema";
import { boardStream } from "@/server/realtime";
import { listAttention, resolveAttention } from "@/server/services/attention";
import { boardSnapshot } from "@/server/services/board";
import { createDemo, simulateScan } from "@/server/services/demo";
import { purgeExpired } from "@/server/services/housekeeping";
import { blockLot, unblockLot } from "@/server/services/lots";
import { returnToLine, scrapUnit, sendToRepair } from "@/server/services/quality";
import { search, traceLot, traceUnit, unitsWithLot } from "@/server/services/trace";
import { seededRandom } from "./tablet";
import { countRows, makeWorkshop, startLine, type Workshop } from "./workshop";

async function shiftAroundTheClock(shop: Workshop) {
  await shop.run((tx) =>
    tx.execute(
      sql`update shift set start_minute = 0, end_minute = 1439, break_start_minute = null, break_minutes = 0`,
    ),
  );
}

async function runUnits() {
  const shop = await makeWorkshop();
  await shiftAroundTheClock(shop);
  const order = await shop.release(5);
  const s = (n: number) => `${order.code}-000${n}`;
  const line = await startLine(shop, order.code);
  const { a1, a2, t1, t2 } = line;
  for (const n of [1, 2, 3]) {
    await a1.scan("pass", s(n));
    await a2.scan("pass", s(n));
  }
  await t1.scan("pass", s(1));
  await t2.scan("fail", s(2), { defectCode: "FUNCTION" });
  await t1.scan("fail", s(3), { defectCode: "FUNCTION" });
  await shop.run((tx) => returnToLine(tx, shop.actor, s(2), 20, "Loose cable"));
  await a2.scan("pass", s(2));
  await t1.scan("pass", s(2));
  await shop.run((tx) => scrapUnit(tx, shop.actor, s(3), "Cracked board"));
  return { shop, order, s, line };
}

describe("live board", () => {
  it("derives output, first pass yield, defects and waiting units from what was scanned", async () => {
    const { shop, order } = await runUnits();
    const board = (await boardSnapshot(shop.id, shop.lineId))!;
    expect(board).toMatchObject({
      output: 2,
      scrapped: 1,
      finished: 3,
      finishedClean: 1,
      inRepair: 0,
      held: 0,
    });
    expect(board.defects).toEqual([{ code: "FUNCTION", name: "Fails the function test", count: 2 }]);
    expect(board.hours.reduce((sum, h) => sum + h.output, 0)).toBe(2);
    const station = (code: string) => board.stations.find((x) => x.code === code)!;
    expect(station("A1")).toMatchObject({ passed: 3, waiting: 2, order: order.code });
    expect(station("A2")).toMatchObject({ passed: 4, firstTries: 3, firstPasses: 3, waiting: 0 });
    expect(station("T1").firstTries + station("T2").firstTries).toBe(3);
    expect(station("T1").firstPasses + station("T2").firstPasses).toBe(1);
    expect(board.stations.map((x) => x.code)).toEqual(["A1", "A2", "T1", "T2"]);
  });

  it("shows nothing of a line that belongs to another workshop", async () => {
    const [shop, other] = [await makeWorkshop(), await makeWorkshop()];
    expect(await boardSnapshot(other.id, shop.lineId)).toBeNull();
  });

  it("pushes a scan to every open board within a second", async () => {
    const shop = await makeWorkshop();
    await shiftAroundTheClock(shop);
    const order = await shop.release(2);
    const { a1 } = await startLine(shop, order.code);
    const abort = new AbortController();
    const boards = await Promise.all(
      [1, 2].map(async () => watchBoard(await openStream(shop, abort.signal))),
    );
    for (const board of boards) await board.until((x) => x.stations[0]!.passed === 0);
    await new Promise((resolve) => setTimeout(resolve, 400));
    const scannedAt = performance.now();
    await a1.scan("pass", `${order.code}-0001`);
    for (const board of boards) await board.until((x) => x.stations[0]!.passed === 1);
    expect(performance.now() - scannedAt).toBeLessThan(1000);
    abort.abort();
  });

  it("stops as soon as the viewer has lost access", async () => {
    const shop = await makeWorkshop();
    const signal = new AbortController().signal;
    const board = watchBoard(await openStream(shop, signal, { mayWatch: async () => false }));
    await expect(board.until(() => false)).rejects.toThrow("stream ended");
  });

  it("asks the viewer to renew before the stream ends", async () => {
    const shop = await makeWorkshop();
    const onEnd = vi.fn();
    const response = await openStream(shop, new AbortController().signal, { seconds: 0.2, onEnd });
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = "";
    while (!text.includes("event: renew")) text += (await reader.read()).value;
    expect(text).toMatch(/^data: /);
    expect(onEnd).not.toHaveBeenCalled();
    await reader.cancel();
    expect(onEnd).toHaveBeenCalledOnce();
  });

  it("gives one picture and ends when the live allowance is used up", async () => {
    const shop = await makeWorkshop();
    const onEnd = vi.fn();
    const response = await openStream(shop, new AbortController().signal, { seconds: 0, onEnd });
    const [, data] = (await response.text()).match(/^event: later\ndata: (.*)\n\n$/)!;
    expect(JSON.parse(data!).line.id).toBe(shop.lineId);
    expect(onEnd).toHaveBeenCalledOnce();
  });
});

function openStream(
  shop: { id: string; lineId: string },
  signal: AbortSignal,
  viewing: Partial<Parameters<typeof boardStream>[3]> = {},
) {
  return boardStream(shop.id, shop.lineId, signal, { mayWatch: async () => true, seconds: 60, ...viewing });
}

function watchBoard(response: Response) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  const next = async (): Promise<BoardSnapshot> => {
    for (;;) {
      const end = text.indexOf("\n\n");
      if (end >= 0) {
        const message = text.slice(0, end);
        text = text.slice(end + 2);
        if (message.startsWith("data: ")) return JSON.parse(message.slice(6));
        continue;
      }
      const { value, done } = await reader.read();
      if (done) throw new Error("stream ended");
      text += value;
    }
  };
  return {
    until: async (match: (snapshot: BoardSnapshot) => boolean) => {
      for (;;) {
        const snapshot = await next();
        if (match(snapshot)) return snapshot;
      }
    },
  };
}

describe("traceability", () => {
  it("keeps the order of the steps when the clock of a tablet is behind", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const { a1, a2 } = await startLine(shop, order.code);
    const serial = `${order.code}-0001`;
    await a1.scan("pass", serial);
    await a2.send(a2.make("pass", serial, { occurredAt: new Date(Date.now() - 60_000) }));
    const story = (await shop.run((tx) => traceUnit(tx, serial)))!;
    expect(story.events.map((e) => e.station)).toEqual(["A1", "A2"]);
  });

  it("tells the full story of one unit", async () => {
    const { shop, s } = await runUnits();
    const story = (await shop.run((tx) => traceUnit(tx, s(2))))!;
    expect(story).toMatchObject({ status: "completed", reworkCount: 1, itemCode: "LAMP" });
    expect(story.events.map((e) => [e.kind, e.stepSeq, e.station, e.attempt])).toEqual([
      ["pass", 10, "A1", 1],
      ["pass", 20, "A2", 1],
      ["fail", 30, "T2", 1],
      ["rework", 20, null, null],
      ["pass", 20, "A2", 2],
      ["pass", 30, "T1", 2],
    ]);
    expect(story.events[2]).toMatchObject({ defectCode: "FUNCTION", member: "Operator" });
    expect(story.materials.map((m) => [m.lotCode, m.qty])).toEqual([
      ["LED-A", "12"],
      ["HSG-A", "1"],
    ]);
  });

  it("finds every unit that used a lot, whatever happened to it later", async () => {
    const { shop, s } = await runUnits();
    const lot = (await shop.run((tx) => traceLot(tx, "LED-A")))!;
    expect(lot).toMatchObject({
      total: 3,
      used: "36",
      byStatus: { completed: 2, scrapped: 1 },
      loadedAt: ["A1"],
    });
    const units = await shop.run((tx) => unitsWithLot(tx, lot.id));
    expect(units.map((u) => u.serial)).toEqual([s(1), s(2), s(3)]);
    expect(await shop.run((tx) => traceLot(tx, "NOPE"))).toBeNull();
  });

  it("finds units, lots and orders by part of a code, and treats wildcards as text", async () => {
    const { shop, order } = await runUnits();
    const found = await shop.run((tx) => search(tx, order.code.toLowerCase()));
    expect(found.filter((f) => f.kind === "order")).toHaveLength(1);
    expect(found.filter((f) => f.kind === "unit")).toHaveLength(5);
    expect((await shop.run((tx) => search(tx, "led"))).map((f) => f.code)).toEqual(["LED-A", "LED-B"]);
    expect(await shop.run((tx) => search(tx, "%"))).toEqual([]);
  });

  it("stops a blocked lot at the station and lets it through again when released", async () => {
    const { shop, s, line } = await runUnits();
    await shop.run((tx) => blockLot(tx, shop.actor, "LED-A", "Wrong colour"));
    expect(await line.a1.scan("pass", s(4))).toMatchObject({
      reason: "lot_blocked",
      detail: { why: "Wrong colour" },
    });
    await shop.run((tx) => unblockLot(tx, shop.actor, "LED-A"));
    expect(await line.a1.scan("pass", s(4))).toMatchObject({ outcome: "accepted" });
  });

  it("reopens a completed order when a finished unit goes back to repair", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const serial = `${order.code}-0001`;
    const { a1, a2, t1 } = await startLine(shop, order.code);
    for (const station of [a1, a2, t1]) await station.scan("pass", serial);
    const defect = await shop.run((tx) =>
      rows<{ id: string }>(tx, sql`select id from defect_code where code = 'DAMAGE'`),
    );
    await shop.run((tx) => sendToRepair(tx, shop.actor, serial, defect[0]!.id, "Scratch found at packing"));
    expect(await shop.unitState(serial)).toMatchObject({ status: "in_repair", hadDefect: true });
    expect(await a1.scan("start_order", order.code)).toMatchObject({ outcome: "accepted" });
  });
});

describe("scans that need attention", () => {
  it("lists held and late refused scans until somebody resolves them", async () => {
    const { shop, s, line } = await runUnits();
    await line.a2.scan("pass", s(5), { unattended: true });
    await line.t1.scan("pass", s(1), { unattended: true });
    await line.t1.scan("pass", s(1));
    const open = await shop.run((tx) => listAttention(tx));
    expect(open.map((i) => [i.outcome, i.reason, i.station]).sort()).toEqual([
      ["held", "step_skipped", "A2"],
      ["rejected", "completed", "T1"],
    ]);
    for (const { id } of open) await shop.run((tx) => resolveAttention(tx, shop.actor, id));
    expect(await shop.run((tx) => listAttention(tx))).toEqual([]);
    await line.a1.scan("pass", s(5));
    expect(await shop.unitState(s(5))).toMatchObject({ nextSeq: 20 });
    await expect(shop.run((tx) => resolveAttention(tx, shop.actor, open[0]!.id))).rejects.toMatchObject({
      key: "not_found",
    });
  });
});

describe("demo workshops", () => {
  const visitor = async () => {
    const id = randomUUID();
    await db()
      .insert(user)
      .values({ id, name: "Visitor", email: `${id}@demo.invalid`, isAnonymous: true });
    return id;
  };

  it.each([1, 2, 3])("is a believable, consistent workshop (seed %i)", async (seed) => {
    const demo = await createDemo(
      await visitor(),
      seed % 2 ? "en" : "vi",
      "Asia/Ho_Chi_Minh",
      seededRandom(seed),
    );
    const board = (await boardSnapshot(demo.id, demo.lineId))!;
    expect(board.output).toBeGreaterThan(60);
    expect(board.output).toBeLessThan(200);
    expect(board.finishedClean).toBeLessThanOrEqual(board.finished);
    expect(board.stations).toHaveLength(5);
    await inWorkspace(demo.id, async (tx) => {
      expect(await listAttention(tx)).toHaveLength(1);
      expect((await tx.select().from(workspace))[0]).toMatchObject({ isDemo: true });
      const wrong = await rows(
        tx,
        sql`
        select u.serial from unit u join work_order o on o.id = u.work_order_id
        where o.status in ('released', 'completed') and u.status = 'completed'
          and (select count(distinct step_seq) from unit_event e where e.unit_id = u.id and e.kind = 'pass') <> 4
          or u.status = 'in_repair' and not exists (select 1 from defect d where d.unit_id = u.id and d.resolution = 'open')
          or u.status = 'completed' and (select count(*) from unit_material m where m.unit_id = u.id) <> 5`,
      );
      expect(wrong).toEqual([]);
      expect(await countRows(tx, "work_order", sql`status = 'completed'`)).toBe(1);
      expect(await countRows(tx, "unit_event", sql`at > now()`)).toBe(0);
    });
  });

  it("keeps working while watched, through the same rules as real stations", async () => {
    const demo = await createDemo(await visitor(), "en", "Asia/Ho_Chi_Minh", seededRandom(7));
    const random = seededRandom(8);
    for (let i = 0; i < 40; i++) await simulateScan(demo.id, demo.lineId, random);
    await inWorkspace(demo.id, async (tx) => {
      expect(await countRows(tx, "scan_event", sql`outcome = 'accepted'`)).toBe(40);
      expect(await countRows(tx, "scan_event", sql`outcome <> 'accepted'`)).toBe(1);
    });
  });

  it("is deleted when its time is over, with its visitor, and nothing else is", async () => {
    const visitorId = await visitor();
    const demo = await createDemo(visitorId, "en", "UTC", seededRandom(9));
    const real = await makeWorkshop();
    await inWorkspace(demo.id, (tx) =>
      tx.execute(sql`update workspace set expires_at = now() - interval '1 minute'`),
    );
    await db()
      .update(user)
      .set({ createdAt: new Date(Date.now() - 26 * 3_600_000) })
      .where(eq(user.id, visitorId));
    // Another test file may hold the lock of the clean-up at this moment.
    await expect
      .poll(async () => {
        await purgeExpired();
        return inWorkspace(demo.id, (tx) => countRows(tx, "unit"));
      })
      .toBe(0);
    expect(await db().select().from(user).where(eq(user.id, visitorId))).toEqual([]);
    expect(await real.run((tx) => tx.select().from(workspace))).toHaveLength(1);
  });
});
