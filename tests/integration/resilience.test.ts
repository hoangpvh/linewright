import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { rows } from "@/server/db/client";
import { terminal } from "@/server/db/schema";
import { stationState } from "@/server/services/station-state";
import { DeviceRevoked, TerminalEngine } from "@/terminal/engine";
import { TerminalStore } from "@/terminal/store";
import { drained, engines, pause, tablet } from "./tablet";
import { countRows, makeWorkshop } from "./workshop";

describe("a station without a network", () => {
  it("keeps scanning, then delivers everything once and in order", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(20);
    const { engine, network, device } = await tablet(shop, "A1");
    await engine.submit({ type: "start_order", code: order.code });
    await engine.submit({ type: "load_lot", code: "LED-A" });
    await engine.retryNow();

    network.down = true;
    const codes = Array.from({ length: 20 }, (_, i) => `${order.code}-${String(i + 1).padStart(4, "0")}`);
    for (const code of codes)
      expect(await engine.submit({ type: "pass", code })).toMatchObject({ outcome: "queued" });
    expect(engine.current()).toMatchObject({ online: false, queued: 20 });
    expect(await engine.submit({ type: "pass", code: codes[3]! })).toMatchObject({
      outcome: "refused_here",
      reason: "still_queued",
    });
    expect(await engine.submit({ type: "pass", code: "ELSE-0001" })).toMatchObject({
      outcome: "refused_here",
      reason: "unknown_offline",
    });

    network.down = false;
    void engine.retryNow();
    await drained(engine);
    await shop.run(async (tx) => {
      const stored = await rows<{ code: string; seq: number }>(
        tx,
        sql`select code, seq::int as seq from scan_event where type = 'pass' order by seq`,
      );
      expect(stored.map((s) => s.code)).toEqual(codes);
      expect(stored.map((s) => s.seq)).toEqual(codes.map((_, i) => i + 3));
      expect(await countRows(tx, "unit_event")).toBe(20);
      expect((await tx.select().from(terminal).where(eq(terminal.id, device.terminalId)))[0]).toMatchObject({
        lastSeq: 22,
      });
    });
  });

  it("does not count a scan twice when only the answer was lost", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(2);
    const { engine, network } = await tablet(shop, "A1");
    await engine.submit({ type: "start_order", code: order.code });
    await engine.submit({ type: "load_lot", code: "LED-A" });
    network.loseAnswer = 1;
    expect(await engine.submit({ type: "pass", code: `${order.code}-0001` })).toMatchObject({
      outcome: "queued",
    });
    network.loseAnswer = 0;
    await drained(engine);
    expect(engine.current().recent[0]).toMatchObject({ code: `${order.code}-0001`, outcome: "accepted" });
    expect(network.delivered).toBeGreaterThan(1);
    await shop.run(async (tx) => expect(await countRows(tx, "unit_event")).toBe(1));
  });

  it("continues after the browser was closed and opened again", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(3);
    const { engine, network, open } = await tablet(shop, "A1");
    await engine.submit({ type: "start_order", code: order.code });
    await engine.submit({ type: "load_lot", code: "LED-A" });
    await engine.retryNow();
    network.down = true;
    await engine.submit({ type: "pass", code: `${order.code}-0001` });
    await engine.submit({ type: "pass", code: `${order.code}-0002` });
    engine.stop();

    const reopened = await open();
    expect(reopened.current()).toMatchObject({
      online: false,
      queued: 2,
      operator: { name: "Operator", until: null },
      state: { currentOrder: order.code },
    });
    await reopened.submit({ type: "pass", code: `${order.code}-0003` });
    network.down = false;
    void reopened.retryNow();
    await drained(reopened);
    await shop.run(async (tx) => expect(await countRows(tx, "unit_event")).toBe(3));
  });

  it("agrees on numbering again after the tablet lost its storage", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(3);
    const { engine, device, network } = await tablet(shop, "A1");
    await engine.submit({ type: "start_order", code: order.code });
    await engine.submit({ type: "load_lot", code: "LED-A" });
    await engine.submit({ type: "pass", code: `${order.code}-0001` });
    engine.stop();

    const wiped = new TerminalEngine(await TerminalStore.open(randomUUID()), network, {
      backoffMs: { first: 2, max: 20 },
    });
    engines.push(wiped);
    await wiped.start();
    await wiped.setOperator({ id: shop.operatorId, name: "Operator", until: null });
    expect(await wiped.submit({ type: "pass", code: `${order.code}-0002` })).toMatchObject({
      outcome: "accepted",
    });
    expect(await wiped.submit({ type: "pass", code: `${order.code}-0003` })).toMatchObject({
      outcome: "accepted",
    });
    await shop.run(async (tx) => {
      expect((await tx.select().from(terminal).where(eq(terminal.id, device.terminalId)))[0]).toMatchObject({
        lastSeq: 5,
      });
    });
  });

  it("agrees on numbering again after the server was restored from an older backup", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(2);
    const { engine, network } = await tablet(shop, "A1");
    engine.stop();
    const store = await TerminalStore.open(randomUUID());
    const numberFarAheadOfTheServer = 50;
    await store.renumber(numberFarAheadOfTheServer);
    const ahead = new TerminalEngine(store, network, { backoffMs: { first: 2, max: 20 } });
    engines.push(ahead);
    await ahead.start();
    await ahead.setOperator({ id: shop.operatorId, name: "Operator", until: null });
    for (const [type, code] of [
      ["start_order", order.code],
      ["load_lot", "LED-A"],
      ["pass", `${order.code}-0001`],
      ["pass", `${order.code}-0002`],
    ] as const)
      expect(await ahead.submit({ type, code })).toMatchObject({ outcome: "accepted" });
    await shop.run(async (tx) => {
      const stored = await rows<{ seq: number }>(
        tx,
        sql`select seq::int as seq from scan_event order by seq`,
      );
      expect(stored.map((s) => s.seq)).toEqual([1, 2, 3, 4]);
    });
  });

  it("stops when the tablet was unpaired, and keeps what it holds", async () => {
    const shop = await makeWorkshop();
    const { device } = await tablet(shop, "A1");
    const refuse = () => Promise.reject(new DeviceRevoked());
    const engine = new TerminalEngine(await TerminalStore.open(device.terminalId), {
      send: refuse,
      state: refuse,
    });
    engines.push(engine);
    await engine.start();
    await engine.submit({ type: "load_lot", code: "LED-A" });
    expect(engine.current()).toMatchObject({ revoked: true, queued: 1 });
  });

  it("asks for attention when a saved scan is refused later", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(2);
    const { engine, network } = await tablet(shop, "A1");
    await engine.submit({ type: "start_order", code: order.code });
    await engine.retryNow();
    network.down = true;
    await engine.submit({ type: "pass", code: `${order.code}-0001` });
    network.down = false;
    void engine.retryNow();
    await drained(engine);
    const [refused] = engine.current().attention;
    expect(refused).toMatchObject({ code: `${order.code}-0001`, reason: "material_missing" });
    await engine.acknowledge(refused!.id);
    expect(engine.current().attention).toEqual([]);
  });
});

describe("a station that asks how things are", () => {
  it("asks one question at a time and ends with the newest answer", async () => {
    const shop = await makeWorkshop();
    const { engine, network } = await tablet(shop, "A1");
    const ask = network.state.bind(network);
    let open = 0;
    let mostOpen = 0;
    let asked = 0;
    const firstRead = Promise.withResolvers<void>();
    const firstDelivery = Promise.withResolvers<void>();
    network.state = async () => {
      asked += 1;
      open += 1;
      mostOpen = Math.max(mostOpen, open);
      const answer = await ask();
      firstRead.resolve();
      await firstDelivery.promise;
      open -= 1;
      return answer;
    };
    const first = await shop.release(1);
    const early = engine.retryNow();
    await firstRead.promise;
    const second = await shop.release(1);
    const late = [engine.retryNow(), engine.retryNow(), engine.retryNow()];
    firstDelivery.resolve();
    await Promise.all([early, ...late]);
    await expect.poll(() => engine.current().state?.orders.map((o) => o.code)).toContain(second.code);
    await pause(20);
    expect(engine.current().state?.orders.map((o) => o.code)).toEqual([first.code, second.code]);
    expect(mostOpen).toBe(1);
    expect(asked).toBe(2);
  });

  it("does not wait for a scan of the same station that is being saved", async () => {
    const shop = await makeWorkshop();
    const device = await shop.pair("A1");
    await shop.run(async (tx) => {
      await tx.select().from(terminal).where(eq(terminal.id, device.terminalId)).for("update");
      const answer = await Promise.race([stationState(shop.id, device.terminalId), pause(3000)]);
      expect(answer).toMatchObject({ station: { code: "A1" } });
    });
  });
});

describe("several stations", () => {
  it("wait for each other when the later one reconnects first", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const a1 = await tablet(shop, "A1");
    const a2 = await tablet(shop, "A2");
    const t1 = await tablet(shop, "T1");
    for (const t of [a1, a2, t1]) await t.engine.submit({ type: "start_order", code: order.code });
    await a1.engine.submit({ type: "load_lot", code: "LED-A" });
    await a2.engine.submit({ type: "load_lot", code: "HSG-A" });
    for (const t of [a1, a2, t1]) await t.engine.retryNow();

    const serial = `${order.code}-0001`;
    for (const t of [a1, a2, t1]) t.network.down = true;
    for (const t of [a1, a2, t1]) {
      expect(await t.engine.submit({ type: "pass", code: serial })).toMatchObject({ outcome: "queued" });
      await pause(3);
    }
    for (const t of [t1, a2]) {
      t.network.down = false;
      void t.engine.retryNow();
      await drained(t.engine);
    }
    expect(await shop.unitState(serial)).toMatchObject({ status: "waiting" });
    await shop.run(async (tx) => expect(await countRows(tx, "scan_event", sql`outcome = 'held'`)).toBe(2));

    a1.network.down = false;
    void a1.engine.retryNow();
    await drained(a1.engine);
    expect(await shop.unitState(serial)).toMatchObject({ status: "completed" });
    await shop.run(async (tx) => {
      const history = await rows<{ step: number }>(
        tx,
        sql`select step_seq as step from unit_event order by at, recorded_at`,
      );
      expect(history.map((h) => h.step)).toEqual([10, 20, 30]);
      expect(await countRows(tx, "scan_event", sql`outcome <> 'accepted'`)).toBe(0);
      expect(await countRows(tx, "unit_material")).toBe(2);
    });
  });

  it("do not lose a refusal that arrives after the operator moved on, even when its answer was lost", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(1);
    const a1 = await tablet(shop, "A1");
    const a2 = await tablet(shop, "A2", { patienceMs: 20 });
    for (const t of [a1, a2]) await t.engine.submit({ type: "start_order", code: order.code });
    await a1.engine.submit({ type: "load_lot", code: "LED-A" });
    await a2.engine.submit({ type: "load_lot", code: "HSG-A" });
    await drained(a2.engine);
    await a2.engine.retryNow();

    const serial = `${order.code}-0001`;
    a2.network.loseAnswer = 1;
    expect(await a2.engine.submit({ type: "pass", code: serial })).toMatchObject({ outcome: "queued" });
    a2.network.loseAnswer = 0;
    await drained(a2.engine);
    await a1.engine.submit({ type: "pass", code: serial });
    expect(await shop.unitState(serial)).toMatchObject({ status: "in_process", nextSeq: 30 });
    expect(a2.engine.current().attention).toEqual([]);
  });

  it("never both accept the same unit", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(40);
    const [a1, a2, t1, t2] = await Promise.all([
      shop.pair("A1"),
      shop.pair("A2"),
      shop.pair("T1"),
      shop.pair("T2"),
    ]);
    for (const s of [a1, a2, t1, t2]) await s.scan("start_order", order.code);
    await a1.scan("load_lot", "LED-A");
    await a2.scan("load_lot", "HSG-A");
    const codes = Array.from({ length: 40 }, (_, i) => `${order.code}-${String(i + 1).padStart(4, "0")}`);
    await a1.send(...codes.map((c) => a1.make("pass", c)));
    await a2.send(...codes.map((c) => a2.make("pass", c)));

    const answers = [];
    for (const code of codes) {
      const pair = await Promise.all([t1.scan("pass", code), t2.scan("pass", code)]);
      expect(pair.map((p) => p.reason).sort()).toEqual(["completed", null]);
      answers.push(...pair);
    }
    const accepted = answers.filter((a) => a.outcome === "accepted");
    expect(accepted).toHaveLength(40);
    expect(new Set(accepted.map((a) => a.detail.serial)).size).toBe(40);
    await shop.run(async (tx) => {
      expect(await countRows(tx, "unit", sql`status = 'completed'`)).toBe(40);
      expect(await countRows(tx, "unit_event", sql`step_seq = 30`)).toBe(40);
      expect(await countRows(tx, "work_order", sql`status = 'completed'`)).toBe(1);
    });
  });
});
