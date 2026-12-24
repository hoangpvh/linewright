import { sql } from "drizzle-orm";
import { Client } from "pg";
import { describe, expect, it } from "vitest";
import { asUser, db, inWorkspace, rows } from "@/server/db/client";
import { station, workspace } from "@/server/db/schema";
import { authenticateDevice, createPairingCode, pairWithCode, revokeTerminal } from "@/server/services/floor";
import { countRows, makeWorkshop } from "./workshop";

describe("workshops are separate in the database itself", () => {
  it("protects every table that belongs to a workshop", async () => {
    const owner = new Client({ connectionString: process.env.TEST_OWNER_URL });
    await owner.connect();
    const { rows: unprotected } = await owner.query(`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
        and (c.relname = 'workspace' or exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'workspace_id'))`);
    const { rows: role } = await owner.query(`
      select rolbypassrls, rolsuper, (select count(*)::int from pg_tables where tableowner = 'linewright_app') as owns
      from pg_roles where rolname = 'linewright_app'`);
    await owner.end();
    expect(unprotected).toEqual([]);
    expect(role[0]).toEqual({ rolbypassrls: false, rolsuper: false, owns: 0 });
  });

  it("shows nothing without a workshop, and only its own rows with one", async () => {
    const [mine, theirs] = await Promise.all([makeWorkshop(), makeWorkshop()]);
    await db().transaction(async (tx) => expect(await countRows(tx, "station")).toBe(0));
    await inWorkspace(mine.id, async (tx) => {
      expect(await countRows(tx, "station")).toBe(4);
      expect(await countRows(tx, "station", sql`workspace_id = ${theirs.id}`)).toBe(0);
      expect(
        (await tx.update(station).set({ name: "Hacked" }).where(sql`id = ${theirs.stations.A1}`).returning())
          .length,
      ).toBe(0);
    });
  });

  it("refuses rows for, and links into, another workshop", async () => {
    const [mine, theirs] = await Promise.all([makeWorkshop(), makeWorkshop()]);
    await expect(
      mine.run((tx) =>
        tx.insert(station).values({ workspaceId: theirs.id, lineId: theirs.lineId, code: "X", name: "X" }),
      ),
    ).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(
      mine.run((tx) =>
        tx.insert(station).values({ workspaceId: mine.id, lineId: theirs.lineId, code: "X", name: "X" }),
      ),
    ).rejects.toMatchObject({ cause: { code: "23503" } });
  });

  it("lists only the workshops of the signed-in person", async () => {
    const [mine] = await Promise.all([makeWorkshop(), makeWorkshop()]);
    const visible = await asUser(mine.userId, (tx) => tx.select({ id: workspace.id }).from(workspace));
    expect(visible).toEqual([{ id: mine.id }]);
  });

  it("keeps history append-only", async () => {
    const shop = await makeWorkshop();
    for (const statement of [
      sql`delete from audit_log`,
      sql`update unit_event set note = 'x'`,
      sql`delete from unit_material`,
    ]) {
      await expect(shop.run((tx) => tx.execute(statement))).rejects.toMatchObject({
        cause: { code: "42501" },
      });
    }
  });

  it("removes everything when a workshop is deleted", async () => {
    const shop = await makeWorkshop();
    const order = await shop.release(5);
    const a1 = await shop.pair("A1");
    await a1.scan("start_order", order.code);
    await a1.scan("load_lot", "LED-A");
    await a1.scan("pass", `${order.code}-0001`);
    await shop.run((tx) => tx.delete(workspace).where(sql`id = ${shop.id}`));
    await shop.run(async (tx) => {
      const left = await rows<{ n: number }>(
        tx,
        sql`select (select count(*) from unit)::int + (select count(*) from scan_event)::int + (select count(*) from audit_log)::int as n`,
      );
      expect(left[0]!.n).toBe(0);
    });
  });
});

describe("station devices", () => {
  it("work only with their own token, in their own workshop, until revoked", async () => {
    const [mine, theirs] = await Promise.all([makeWorkshop(), makeWorkshop()]);
    const device = await mine.pair("A1");
    const secret = device.token.split(".")[1];
    expect(await authenticateDevice(device.terminalId, device.token)).toMatchObject({
      stationId: mine.stations.A1,
    });
    expect(await authenticateDevice(device.terminalId, `${theirs.id}.${secret}`)).toBeNull();
    expect(await authenticateDevice(device.terminalId, `${mine.id}.wrong`)).toBeNull();
    expect(await authenticateDevice(device.terminalId, undefined)).toBeNull();
    await mine.run((tx) => revokeTerminal(tx, mine.actor, device.terminalId));
    expect(await authenticateDevice(device.terminalId, device.token)).toBeNull();
  });

  it("pair with a code that works once", async () => {
    const shop = await makeWorkshop();
    const { code } = await shop.run((tx) =>
      createPairingCode(tx, shop.actor, { kind: "station", stationId: shop.stations.T1 }),
    );
    const attempts = await Promise.all([
      pairWithCode(code, "Tablet"),
      pairWithCode(code, "Tablet"),
      pairWithCode("WRONG123", "Tablet"),
    ]);
    expect(attempts.filter(Boolean)).toHaveLength(1);
  });
});
