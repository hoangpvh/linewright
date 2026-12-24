import { sql } from "drizzle-orm";
import { expect } from "vitest";
import { rows } from "@/server/db/client";
import { returnToLine } from "@/server/services/quality";
import type { SubmitResult } from "@/terminal/engine";
import { drained, pause, seededRandom, tablet } from "./tablet";
import { countRows, makeWorkshop } from "./workshop";

/** Units move along a line whose four tablets lose messages at random. The ledger must match the floor. */
export async function runChaos(seed: number): Promise<void> {
  const UNITS = 24;
  const random = seededRandom(seed);
  const shop = await makeWorkshop();
  const order = await shop.release(UNITS);
  const [a1, a2, t1, t2] = await Promise.all([
    tablet(shop, "A1", { random, patienceMs: 40 }),
    tablet(shop, "A2", { random, patienceMs: 40 }),
    tablet(shop, "T1", { random, patienceMs: 40 }),
    tablet(shop, "T2", { random, patienceMs: 40 }),
  ]);
  const all = [a1, a2, t1, t2];
  for (const t of all) await t.engine.submit({ type: "start_order", code: order.code });
  await a1.engine.submit({ type: "load_lot", code: "LED-A" });
  await a2.engine.submit({ type: "load_lot", code: "HSG-A" });
  for (const t of all) {
    await t.engine.retryNow();
    Object.assign(t.network, { loseRequest: 0.15, loseAnswer: 0.15, repeat: 0.2, delayMs: 4 });
  }

  let working = true;
  const weather = (async () => {
    while (working) {
      const victim = all[Math.floor(random() * all.length)]!;
      victim.network.down = !victim.network.down;
      if (!victim.network.down) void victim.engine.retryNow();
      await pause(random() * 25);
    }
    for (const t of all) {
      Object.assign(t.network, { down: false, loseRequest: 0, loseAnswer: 0 });
      void t.engine.retryNow();
    }
  })();

  const benches = new Map(all.map((t) => [t, Promise.resolve() as Promise<unknown>]));
  const atBench = (t: (typeof all)[number], work: () => Promise<SubmitResult>): Promise<SubmitResult> => {
    const turn = benches.get(t)!.then(work);
    benches.set(
      t,
      turn.catch(() => {}),
    );
    return turn;
  };
  const scanUntilTaken = async (t: (typeof all)[number], type: "pass" | "fail", code: string) => {
    for (let i = 0; i < 800; i++) {
      const result = await atBench(t, () =>
        t.engine.submit({ type, code, ...(type === "fail" ? { defectCode: "FUNCTION" } : {}) }),
      );
      if (result.outcome === "accepted" || result.outcome === "queued" || result.outcome === "held") {
        if (random() < 0.1) {
          const again = await atBench(t, () => t.engine.submit({ type, code }));
          expect(["rejected", "refused_here", "queued"]).toContain(again.outcome);
        }
        return;
      }
      expect(["step_skipped", "still_queued", "in_repair"]).toContain(result.reason);
      await pause(5 + random() * 10);
    }
    throw new Error(`${code} was never taken at a station`);
  };

  let failures = 0;
  await Promise.all(
    Array.from({ length: UNITS }, async (_, i) => {
      const code = `${order.code}-${String(i + 1).padStart(4, "0")}`;
      await scanUntilTaken(a1, "pass", code);
      await scanUntilTaken(a2, "pass", code);
      const tester = random() < 0.5 ? t1 : t2;
      if (random() < 0.2) {
        failures += 1;
        await scanUntilTaken(tester, "fail", code);
        while ((await shop.unitState(code)).status !== "in_repair") await pause(10);
        await shop.run((tx) => returnToLine(tx, shop.actor, code, 30, "Repaired"));
      }
      await scanUntilTaken(tester, "pass", code);
    }),
  ).finally(() => {
    working = false;
  });
  await weather;
  await drained(...all.map((t) => t.engine));

  await shop.run(async (tx) => {
    expect(await countRows(tx, "unit", sql`status = 'completed'`)).toBe(UNITS);
    expect(await countRows(tx, "unit_event", sql`kind = 'pass'`)).toBe(UNITS * 3);
    expect(await countRows(tx, "unit_event", sql`kind = 'fail'`)).toBe(failures);
    expect(await countRows(tx, "defect", sql`resolution = 'reworked'`)).toBe(failures);
    expect(await countRows(tx, "unit_material")).toBe(UNITS * 2);
    expect(await countRows(tx, "scan_event", sql`outcome = 'held'`)).toBe(0);
    const doubled = await rows(
      tx,
      sql`select unit_id from unit_event where kind = 'pass' group by unit_id, step_seq having count(*) > 1`,
    );
    expect(doubled).toEqual([]);
    const outOfOrder = await rows(
      tx,
      sql`
        select 1 from (select step_seq, kind, lag(step_seq) over (partition by unit_id order by at, recorded_at, id) as before
          from unit_event where kind = 'pass') h where before is not null and before >= step_seq`,
    );
    expect(outOfOrder).toEqual([]);
    const gaps = await rows(
      tx,
      sql`
        select terminal_id from scan_event group by terminal_id having max(seq) <> count(*) or min(seq) <> 1`,
    );
    expect(gaps).toEqual([]);
    expect(await countRows(tx, "work_order", sql`status = 'completed'`)).toBe(1);
  });
}
