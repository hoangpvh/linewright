import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as housekeeping } from "@/app/api/housekeeping/route";
import { auth } from "@/server/auth";
import { db, inWorkspace } from "@/server/db/client";
import { mayStreamLive } from "@/server/rate-limit";
import { boardStream } from "@/server/realtime";
import { advanceDemo, createDemo, simulateScan } from "@/server/services/demo";
import { purgeExpired } from "@/server/services/housekeeping";
import { countRows, makeUser, makeWorkshop } from "./workshop";

const counters = async () =>
  (await db().execute<{ key: string }>(sql`select key from rate_limit order by key`)).rows.map(
    ({ key }) => key,
  );

describe("a host with a monthly allowance", () => {
  beforeEach(() => db().execute(sql`delete from rate_limit`));

  it("gives one viewer only a share of the live streams, then all viewers together the rest", async () => {
    const taken = async (viewer: string) => {
      let streams = 0;
      while (await mayStreamLive(viewer)) streams++;
      return streams;
    };
    expect(await taken("one")).toBe(2);
    let total = 2;
    for (let i = 0; i < 30; i++) total += await taken(`viewer ${i}`);
    expect(total).toBe(40);
  });

  it("remembers the month when old counters are deleted", async () => {
    await mayStreamLive("one");
    await db().execute(sql`update rate_limit set window_start = now() - interval '2 days'`);
    // Another test file may hold the lock of the clean-up at this moment.
    await expect
      .poll(async () => {
        await purgeExpired();
        return counters();
      })
      .toEqual(["liveMonth:all"]);
  });
});

describe("a mail provider with a daily allowance", () => {
  beforeEach(() => db().execute(sql`delete from rate_limit`));

  const post = (path: string, body: object) =>
    auth().handler(
      new Request(`http://localhost:3400/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3400" },
        body: JSON.stringify(body),
      }),
    );
  const signUp = (email: string) =>
    post("/sign-up/email", { email, name: "Visitor", password: "integration-tests" });
  const newAddress = () => `${randomUUID()}@example.com`;

  it("refuses what needs a mail before anything is stored, and nothing else", async () => {
    const [first, second, third] = [newAddress(), newAddress(), newAddress()];
    expect((await signUp(first)).status).toBe(200);
    expect((await signUp(second)).status).toBe(200);

    for (const refused of [
      await signUp(third),
      await post("/request-password-reset", { email: first, redirectTo: "/reset-password" }),
      await post("/send-verification-email", { email: first, callbackURL: "/verified" }),
    ]) {
      expect(refused.status).toBe(503);
      expect(await refused.json()).toMatchObject({ code: "MAILS_USED_UP" });
    }
    const { rowCount } = await db().execute(sql`select 1 from "user" where email = ${third}`);
    expect(rowCount).toBe(0);

    const signIn = await post("/sign-in/email", { email: first, password: "integration-tests" });
    expect(await signIn.json()).toMatchObject({ code: "EMAIL_NOT_VERIFIED" });
  });

  it("sends again on the next day", async () => {
    await signUp(newAddress());
    await signUp(newAddress());
    expect((await signUp(newAddress())).status).toBe(503);
    await db().execute(sql`update rate_limit set window_start = now() - interval '25 hours'`);
    expect((await signUp(newAddress())).status).toBe(200);
  });
});

describe("a host that suspends idle processes", () => {
  const listeners = async () => {
    const { rows } = await db().execute<{ n: number }>(sql`
      select count(*)::int as n from pg_stat_activity where datname = current_database() and query = 'listen line_changed'`);
    return rows[0]!.n;
  };

  it("holds the database listener only while somebody watches", async () => {
    const shop = await makeWorkshop();
    const abort = new AbortController();
    const before = await listeners();
    await boardStream(shop.id, shop.lineId, abort.signal, { mayWatch: async () => true, seconds: 60 });
    await expect.poll(listeners).toBe(before + 1);
    abort.abort();
    await expect.poll(listeners).toBe(before);
  });

  it("does not speed a demo up when several servers run it", async () => {
    const demo = await createDemo(await makeUser(), "en", "Asia/Ho_Chi_Minh");
    expect((await simulateScan(demo.id, demo.lineId)).scanned).not.toBeNull();
    const early = await simulateScan(demo.id, demo.lineId, Math.random, true);
    expect(early.scanned).toBeNull();
    expect(early.wait).toBeGreaterThan(0);
  });

  it("moves a quiet demo by one scan for a look that is over at once", async () => {
    const demo = await createDemo(await makeUser(), "en", "Asia/Ho_Chi_Minh");
    const scans = () => inWorkspace(demo.id, (tx) => countRows(tx, "scan_event"));
    const before = await scans();
    await advanceDemo(demo.id, demo.lineId);
    expect(await scans(), "the example scan has just arrived").toBe(before);
    await inWorkspace(demo.id, (tx) => tx.execute(sql`update terminal set last_seq = last_seq + 1`));
    await advanceDemo(demo.id, demo.lineId);
    await advanceDemo(demo.id, demo.lineId);
    expect(await scans(), "one scan was due").toBe(before + 1);
  });
});

describe("the daily clean-up", () => {
  const call = (authorization?: string) =>
    housekeeping(
      new Request("http://test/api/housekeeping", { headers: authorization ? { authorization } : {} }),
    );

  it("answers only the scheduler", async () => {
    expect((await call()).status).toBe(401);
    expect((await call(`Bearer ${randomUUID()}`)).status).toBe(401);
    const answer = await call("Bearer housekeeping-tests-only");
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ demoWorkshops: expect.any(Number) });
  });
});
