import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, inWorkspace } from "@/server/db/client";
import { member, user, workspace } from "@/server/db/schema";
import { exportAccount, exportedTables, exportWorkspace } from "@/server/services/export";
import {
  acceptInvite,
  createInvite,
  deleteAccount,
  FORMER_MEMBER,
  listPeople,
  readInvite,
  saveMember,
} from "@/server/services/people";
import { deleteWorkspace } from "@/server/services/workspaces";
import { countRows, makeUser, makeWorkshop, startLine } from "./workshop";

const person = { name: "New Admin", role: "admin" as const, badgeCode: "", active: true };

describe("people", () => {
  it("lets an invited person join once, with the role chosen for them", async () => {
    const shop = await makeWorkshop();
    const memberId = await shop.run((tx) => saveMember(tx, shop.actor, null, { ...person, role: "planner" }));
    const token = await shop.run((tx) => createInvite(tx, shop.actor, memberId));
    expect(await readInvite(token)).toMatchObject({ workspace: "Xưởng Thử", role: "planner" });
    const [first, second] = [await makeUser("First"), await makeUser("Second")];
    await acceptInvite(token, first);
    await expect(acceptInvite(token, second)).rejects.toMatchObject({ key: "invite_used" });
    expect(await readInvite(token)).toBeNull();
    const people = await shop.run((tx) => listPeople(tx));
    expect(people.find((p) => p.id === memberId)).toMatchObject({
      role: "planner",
      email: `${first}@example.com`,
    });
  });

  it("replaces an older invitation and refuses made-up ones", async () => {
    const shop = await makeWorkshop();
    const memberId = await shop.run((tx) => saveMember(tx, shop.actor, null, person));
    const old = await shop.run((tx) => createInvite(tx, shop.actor, memberId));
    await shop.run((tx) => createInvite(tx, shop.actor, memberId));
    expect(await readInvite(old)).toBeNull();
    expect(await readInvite("nonsense")).toBeNull();
    expect(await readInvite(`${shop.id}.nonsense`)).toBeNull();
  });

  it("never leaves a workshop without an admin who can sign in", async () => {
    const shop = await makeWorkshop();
    const demote = { name: "Test Owner", role: "operator" as const, badgeCode: "ST-OWNER", active: true };
    await expect(shop.run((tx) => saveMember(tx, shop.actor, shop.memberId, demote))).rejects.toMatchObject({
      key: "last_admin",
    });
    await shop.run((tx) => saveMember(tx, shop.actor, null, person));
    await expect(shop.run((tx) => saveMember(tx, shop.actor, shop.memberId, demote))).rejects.toMatchObject({
      key: "last_admin",
    });
    await expect(deleteAccount(shop.userId)).rejects.toMatchObject({ key: "sole_admin" });
  });

  it("keeps production history but not the name when an account is deleted", async () => {
    const shop = await makeWorkshop();
    const otherId = await shop.run((tx) => saveMember(tx, shop.actor, null, person));
    await acceptInvite(await shop.run((tx) => createInvite(tx, shop.actor, otherId)), await makeUser());
    await deleteAccount(shop.userId);
    expect(await db().select().from(user).where(eq(user.id, shop.userId))).toEqual([]);
    const [left] = await shop.run((tx) => tx.select().from(member).where(eq(member.id, shop.memberId)));
    expect(left).toMatchObject({ userId: null, name: FORMER_MEMBER, active: false });
    expect((await shop.run((tx) => listPeople(tx))).map((p) => p.id)).not.toContain(shop.memberId);
  });
});

describe("export and deletion", () => {
  it("exports every table of a workshop without secrets, and nothing of another one", async () => {
    const [shop, other] = [await makeWorkshop(), await makeWorkshop()];
    const order = await shop.release(3);
    const { a1 } = await startLine(shop, order.code);
    await a1.scan("pass", `${order.code}-0001`);
    await other.release(2);

    const text = await new Response(exportWorkspace(shop.id)).text();
    const data = JSON.parse(text) as Record<string, Record<string, unknown>[]>;
    expect(data.unit).toHaveLength(3);
    expect(data.unit_event).toHaveLength(1);
    expect(data.terminal!.length).toBe(4);
    expect(text).not.toContain(other.id);
    expect(text).not.toMatch(/token_hash|code_hash|user_id/);
  });

  it("includes every workshop table that exists, except codes that only open doors", async () => {
    const found = await db().execute<{ name: string }>(sql`
      select table_name as name from information_schema.columns where table_schema = 'public' and column_name = 'workspace_id'`);
    const doors = ["invite", "pairing_code"];
    expect(
      found.rows
        .map((r) => r.name)
        .filter((n) => !doors.includes(n))
        .sort(),
    ).toEqual(exportedTables.filter((t) => t !== "workspace").sort());
  });

  it("exports an account with its memberships", async () => {
    const shop = await makeWorkshop();
    expect(await exportAccount(shop.userId)).toMatchObject({
      profile: { email: `${shop.userId}@example.com` },
      memberships: [{ workspace: "Xưởng Thử", role: "admin" }],
    });
  });

  it("deletes a workshop with everything in it", async () => {
    const [shop, other] = [await makeWorkshop(), await makeWorkshop()];
    const order = await shop.release(5);
    const { a1 } = await startLine(shop, order.code);
    await a1.scan("pass", `${order.code}-0001`);
    await a1.scan("fail", `${order.code}-0002`, { defectCode: "SOLDER" });
    await other.release(1);
    await deleteWorkspace(shop.id);
    await inWorkspace(shop.id, async (tx) => {
      for (const table of exportedTables) expect([table, await countRows(tx, table)]).toEqual([table, 0]);
    });
    expect(await other.run((tx) => tx.select().from(workspace))).toHaveLength(1);
    expect(await other.run((tx) => countRows(tx, "unit"))).toBe(1);
  });
});
