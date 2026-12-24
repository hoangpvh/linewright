import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { rows } from "@/server/db/client";
import { lot, scanEvent, unitMaterial, workOrder } from "@/server/db/schema";
import { closeOrder } from "@/server/services/orders";
import { returnToLine, scrapUnit, sendToRepair } from "@/server/services/quality";
import { completeOrderIfDone, peekUnit } from "@/server/services/scanning";
import { countRows, makeWorkshop, startLine } from "./workshop";

describe("a unit on its way through the line", () => {
  it("passes every station, keeps its material lots and completes the order", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const { a1, a2, t1 } = await startLine(shop, order.code);
    const serial = `${order.code}-0001`;

    expect(await a1.scan("pass", serial)).toMatchObject({
      outcome: "accepted",
      detail: { step: "Place board", next: "Fit housing", stations: "A2" },
    });
    expect(await a2.scan("pass", serial)).toMatchObject({ outcome: "accepted" });
    expect(await t1.scan("pass", serial)).toMatchObject({
      outcome: "accepted",
      detail: { next: null, status: "completed" },
    });

    expect(await shop.unitState(serial)).toMatchObject({
      status: "completed",
      nextSeq: null,
      hadDefect: false,
    });
    await shop.run(async (tx) => {
      const used = await tx.select().from(unitMaterial);
      expect(used.map((u) => [u.stepSeq, u.qty]).sort()).toEqual([
        [10, "12.000000"],
        [20, "1.000000"],
      ]);
      const [done] = await tx.select().from(workOrder).where(eq(workOrder.id, order.id));
      expect(done).toMatchObject({ status: "completed" });
    });
  });

  it("closes the order on a retry when the server stopped before doing so", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const { a1, a2, t1 } = await startLine(shop, order.code);
    const serial = `${order.code}-0001`;
    await a1.scan("pass", serial);
    await a2.scan("pass", serial);
    const last = t1.make("pass", serial);
    await t1.send(last);
    const status = () =>
      shop.run(
        async (tx) => (await tx.select().from(workOrder).where(eq(workOrder.id, order.id)))[0]!.status,
      );
    await shop.run((tx) =>
      tx.update(workOrder).set({ status: "released", closedAt: null }).where(eq(workOrder.id, order.id)),
    );
    expect(await status()).toBe("released");
    await t1.send(last);
    expect(await status()).toBe("completed");
  });

  it("tells an inspector about a refusal beforehand and changes nothing", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(2);
    const { a1, a2, t1 } = await startLine(shop, order.code);
    const [first, second] = [`${order.code}-0001`, `${order.code}-0002`];
    await a1.scan("pass", first);
    await a2.scan("pass", first);
    const peek = (serial: string) => peekUnit(shop.id, t1.terminalId, serial);
    expect(await peek(first)).toBeNull();
    expect(await peek(second)).toMatchObject({ reason: "step_skipped", detail: { step: "Place board" } });
    expect(await peek("NOPE-0001")).toMatchObject({ reason: "unknown_label" });
    expect(await shop.unitState(first)).toMatchObject({ status: "in_process", nextSeq: 30 });
    await shop.run(async (tx) => expect(await countRows(tx, "unit_event")).toBe(2));
  });

  it("refuses what would break the route, and records the attempt", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(3);
    const { a1, a2, t1 } = await startLine(shop, order.code);
    const serial = `${order.code}-0001`;

    expect(await a2.scan("pass", serial)).toMatchObject({
      outcome: "rejected",
      reason: "step_skipped",
      detail: { step: "Place board", stations: "A1" },
    });
    await a1.scan("pass", serial);
    expect(await a1.scan("pass", serial)).toMatchObject({ outcome: "rejected", reason: "already_done" });
    expect(await t1.scan("pass", "NOPE-0001")).toMatchObject({ reason: "unknown_label" });
    expect(await a1.scan("pass", serial, { operatorId: shop.id })).toMatchObject({
      reason: "unknown_operator",
    });
    expect(await a1.scan("fail", `${order.code}-0002`, { defectCode: "XX" })).toMatchObject({
      reason: "unknown_defect",
    });
    await shop.run(async (tx) => {
      expect(await countRows(tx, "scan_event", sql`outcome = 'rejected'`)).toBe(5);
      expect(await countRows(tx, "unit_event")).toBe(1);
    });
  });

  it("keeps two orders on one line apart", async () => {
    const shop = await makeWorkshop();
    const first = await shop.release(2);
    const second = await shop.release(2);
    const { a1 } = await startLine(shop, first.code);
    expect(await a1.scan("pass", `${second.code}-0001`)).toMatchObject({
      reason: "wrong_order",
      detail: { order: second.code, running: first.code },
    });
    await a1.scan("start_order", second.code);
    expect(await a1.scan("pass", `${second.code}-0001`)).toMatchObject({ outcome: "accepted" });
  });

  it("needs material on the station and stops at a blocked lot", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(3);
    const a1 = await shop.pair("A1");
    await a1.scan("start_order", order.code);
    expect(await a1.scan("pass", `${order.code}-0001`)).toMatchObject({
      reason: "material_missing",
      detail: { item: "LED" },
    });
    expect(await a1.scan("load_lot", "HSG-A")).toMatchObject({ reason: "lot_not_needed" });
    expect(await a1.scan("load_lot", "NOPE")).toMatchObject({ reason: "unknown_lot" });
    await a1.scan("load_lot", "LED-A");
    expect(await a1.scan("pass", `${order.code}-0001`)).toMatchObject({ outcome: "accepted" });

    await shop.run((tx) =>
      tx.update(lot).set({ blockedAt: new Date(), blockReason: "Wrong bin" }).where(eq(lot.code, "LED-A")),
    );
    expect(await a1.scan("pass", `${order.code}-0002`)).toMatchObject({
      reason: "lot_blocked",
      detail: { lot: "LED-A", why: "Wrong bin" },
    });
    await a1.scan("load_lot", "LED-B");
    expect(await a1.scan("pass", `${order.code}-0002`)).toMatchObject({ outcome: "accepted" });
  });
});

describe("repair", () => {
  it("returns a unit to a step, counts attempts and stops at the limit", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const { a1, a2, t1, t2 } = await startLine(shop, order.code);
    const serial = `${order.code}-0001`;
    await a1.scan("pass", serial);
    await a2.scan("pass", serial);

    for (const round of [1, 2]) {
      expect(await t1.scan("fail", serial, { defectCode: "FUNCTION" })).toMatchObject({
        outcome: "accepted",
        detail: { status: "in_repair" },
      });
      expect(await t2.scan("pass", serial)).toMatchObject({ reason: "in_repair" });
      await shop.run((tx) => returnToLine(tx, shop.actor, serial, 30, "Reflowed joint"));
      expect(await shop.unitState(serial)).toMatchObject({
        status: "in_process",
        nextSeq: 30,
        reworkCount: round,
      });
    }
    await t1.scan("fail", serial, { defectCode: "FUNCTION" });
    await expect(shop.run((tx) => returnToLine(tx, shop.actor, serial, 30, "Again"))).rejects.toMatchObject({
      key: "rework_limit",
    });

    const orderId = await shop.run((tx) => scrapUnit(tx, shop.actor, serial, "Board burnt"));
    await completeOrderIfDone(shop.id, orderId);
    await shop.run(async (tx) => {
      const attempts = await rows<{ attempt: number }>(
        tx,
        sql`select attempt from unit_event where step_seq = 30 and kind = 'fail' order by attempt`,
      );
      expect(attempts.map((a) => a.attempt)).toEqual([1, 2, 3]);
      expect((await tx.select().from(workOrder))[0]).toMatchObject({ status: "completed" });
    });
  });

  it("keeps the first lot on record when a repaired unit gets a second one", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const { a1 } = await startLine(shop, order.code);
    const serial = `${order.code}-0001`;
    await a1.scan("pass", serial);
    await shop.run(async (tx) =>
      sendToRepair(
        tx,
        shop.actor,
        serial,
        (await rows<{ id: string }>(tx, sql`select id from defect_code where code = 'WRONG'`))[0]!.id,
        null,
      ),
    );
    await shop.run((tx) => returnToLine(tx, shop.actor, serial, 10, "Replaced LED"));
    await a1.scan("load_lot", "LED-B");
    expect(await a1.scan("pass", serial)).toMatchObject({ outcome: "accepted" });
    const lots = await shop.run((tx) =>
      rows<{ code: string }>(
        tx,
        sql`select l.code from unit_material m join lot l on l.id = m.lot_id order by 1`,
      ),
    );
    expect(lots.map((l) => l.code)).toEqual(["LED-A", "LED-B"]);
  });

  it("reopens a completed order when a finished unit turns out bad", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const { a1, a2, t1 } = await startLine(shop, order.code);
    const serial = `${order.code}-0001`;
    for (const s of [a1, a2, t1]) await s.scan("pass", serial);
    await shop.run(async (tx) =>
      sendToRepair(
        tx,
        shop.actor,
        serial,
        (await rows<{ id: string }>(tx, sql`select id from defect_code where code = 'DAMAGE'`))[0]!.id,
        "Scratch",
      ),
    );
    expect(await shop.unitState(serial)).toMatchObject({
      status: "in_repair",
      nextSeq: 30,
      finishedAt: null,
    });
    expect((await shop.run((tx) => tx.select().from(workOrder)))[0]).toMatchObject({
      status: "released",
      completedAt: null,
    });
  });
});

describe("orders", () => {
  it("cannot be changed after release, even with direct SQL", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(2);
    const attempts = [
      sql`update work_order set qty = 99 where id = ${order.id}`,
      sql`update work_order_material set qty_required = 1 where work_order_id = ${order.id}`,
      sql`delete from work_order_step where work_order_id = ${order.id}`,
      sql`delete from work_order where id = ${order.id}`,
      sql`update work_order set status = 'draft' where id = ${order.id}`,
    ];
    for (const attempt of attempts) {
      await expect(shop.run((tx) => tx.execute(attempt))).rejects.toMatchObject({ cause: { code: "LW001" } });
    }
  });

  it("freeze exact material needs", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(50);
    const needs = await shop.run((tx) =>
      rows(
        tx,
        sql`select item_code as code, qty_required::text as qty, step_seq as step from work_order_material where work_order_id = ${order.id} order by 1`,
      ),
    );
    expect(needs).toEqual([
      { code: "HOUSING", qty: "50.0000", step: 20 },
      { code: "LED", qty: "612.0000", step: 10 },
    ]);
  });

  it("close early only when nothing is left on the line", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(3);
    const { a1, a2, t1 } = await startLine(shop, order.code);
    await a1.scan("pass", `${order.code}-0001`);
    await expect(shop.run((tx) => closeOrder(tx, shop.actor, order.code))).rejects.toMatchObject({
      key: "units_on_line",
      detail: { count: 1 },
    });
    await a2.scan("pass", `${order.code}-0001`);
    await t1.scan("pass", `${order.code}-0001`);
    expect(await shop.run((tx) => closeOrder(tx, shop.actor, order.code))).toBe(2);
    expect(await a1.scan("pass", `${order.code}-0002`)).toMatchObject({ reason: "voided" });
  });

  it("number themselves without gaps when created at the same moment", async () => {
    const shop = await makeWorkshop();
    const orders = await Promise.all(Array.from({ length: 6 }, () => shop.release(1)));
    expect(new Set(orders.map((o) => o.code.slice(-3)))).toEqual(
      new Set(["001", "002", "003", "004", "005", "006"]),
    );
  });
});

it("stores which scans were refused, with the operator and station", async () => {
  const shop = await makeWorkshop();
  const order = await shop.release(1);
  const { a2 } = await startLine(shop, order.code);
  await a2.scan("pass", `${order.code}-0001`);
  const [row] = await shop.run((tx) => tx.select().from(scanEvent).where(eq(scanEvent.outcome, "rejected")));
  expect(row).toMatchObject({
    operatorId: shop.operatorId,
    stationId: shop.stations.A2,
    reason: "step_skipped",
  });
});
