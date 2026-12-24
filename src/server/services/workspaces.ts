import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Locale } from "@/i18n/locales";
import { type Actor, record } from "../audit";
import { db, inWorkspace, type Tx } from "../db/client";
import { defectCode, member, shift, workspace } from "../db/schema";
import { log } from "../log";
import { typedCode } from "../secrets";

const DEFECTS: Record<Locale, [code: string, name: string][]> = {
  en: [
    ["SOLDER", "Bad solder joint"],
    ["MISSING", "Missing part"],
    ["WRONG", "Wrong part or wrong way round"],
    ["DAMAGE", "Scratched, cracked or dented"],
    ["NOPOWER", "Does not power on"],
    ["FUNCTION", "Fails the function test"],
  ],
  vi: [
    ["SOLDER", "Mối hàn không đạt"],
    ["MISSING", "Thiếu linh kiện"],
    ["WRONG", "Sai linh kiện hoặc ngược chiều"],
    ["DAMAGE", "Trầy, nứt hoặc móp"],
    ["NOPOWER", "Không lên nguồn"],
    ["FUNCTION", "Không đạt kiểm tra chức năng"],
  ],
};
const DAY_SHIFT: Record<Locale, string> = { en: "Day shift", vi: "Ca ngày" };

export type NewWorkspace = {
  name: string;
  timezone: string;
  locale: Locale;
  owner: { userId: string; name: string };
  demoUntil?: Date;
};

export type CreatedWorkspace = { id: string; slug: string; memberId: string };

function slugBase(name: string): string {
  return name
    .replace(/[đĐ]/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
}

export function badge(prefix: "OP" | "ST"): string {
  return `${prefix}-${typedCode(6)}`;
}

export async function createWorkspace(input: NewWorkspace): Promise<CreatedWorkspace> {
  const id = (await db().execute<{ id: string }>(sql`select uuidv7() as id`)).rows[0]!.id;
  const slug = [slugBase(input.name), typedCode(5).toLowerCase()].filter(Boolean).join("-");
  return inWorkspace(id, async (tx) => {
    await tx.insert(workspace).values({
      id,
      slug,
      name: input.name,
      timezone: input.timezone,
      isDemo: Boolean(input.demoUntil),
      expiresAt: input.demoUntil ?? null,
    });
    const [owner] = await tx
      .insert(member)
      .values({
        workspaceId: id,
        userId: input.owner.userId,
        name: input.owner.name,
        role: "admin",
        badgeCode: badge("ST"),
      })
      .returning({ id: member.id });
    await tx.insert(shift).values({
      workspaceId: id,
      name: DAY_SHIFT[input.locale],
      startMinute: 480,
      endMinute: 1020,
      breakStartMinute: 720,
      breakMinutes: 60,
    });
    await tx
      .insert(defectCode)
      .values(DEFECTS[input.locale].map(([code, name]) => ({ workspaceId: id, code, name })));
    await record(tx, { workspaceId: id, memberId: owner!.id }, "workspace.create", input.name);
    return { id, slug, memberId: owner!.id };
  });
}

export async function updateWorkspace(
  tx: Tx,
  actor: Actor,
  input: { name: string; timezone: string },
): Promise<void> {
  await tx.update(workspace).set(input).where(eq(workspace.id, actor.workspaceId));
  await record(tx, actor, "workspace.update", input.name, { timezone: input.timezone });
}

/** Removes the workshop with everything in it. The database cascades from the workspace row. */
export async function deleteWorkspace(workspaceId: string): Promise<void> {
  await inWorkspace(workspaceId, (tx) => tx.delete(workspace).where(eq(workspace.id, workspaceId)));
  log.info("workspace.deleted", { workspaceId });
}
