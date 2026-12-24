import "server-only";
import { and, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { asUser, inWorkspace, type Tx } from "./db/client";
import { member, type Role, workspace } from "./db/schema";
import { Refusal } from "./errors";

const PERMISSIONS = {
  "people.manage": ["admin"],
  "workspace.manage": ["admin"],
  "floor.manage": ["admin", "planner"],
  "devices.manage": ["admin", "line_leader"],
  "master.manage": ["admin", "planner"],
  "orders.manage": ["admin", "planner"],
  "lots.manage": ["admin", "planner", "line_leader"],
  "quality.decide": ["admin", "line_leader"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export type Access = {
  workspace: typeof workspace.$inferSelect;
  member: typeof member.$inferSelect;
};

export function may(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const currentUser = cache(async () => {
  const found = await auth().api.getSession({ headers: await headers() });
  return found?.user ?? null;
});

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/sign-in");
  return user;
}

export async function findAccess(userId: string, slug: string): Promise<Access | null> {
  const [found] = await asUser(userId, (tx) =>
    tx
      .select({ workspace, member })
      .from(workspace)
      .innerJoin(member, eq(member.workspaceId, workspace.id))
      .where(and(eq(workspace.slug, slug), eq(member.userId, userId), eq(member.active, true))),
  );
  return found ?? null;
}

/** The workshop named in the address, or "not found" if this person does not belong to it. */
export const enterWorkspace = cache(async (slug: string): Promise<Access> => {
  const user = await requireUser();
  const access = await findAccess(user.id, slug);
  if (!access) notFound();
  return access;
});

export async function listWorkspaces(userId: string) {
  return asUser(userId, (tx) =>
    tx
      .select({
        id: workspace.id,
        slug: workspace.slug,
        name: workspace.name,
        isDemo: workspace.isDemo,
        role: member.role,
      })
      .from(workspace)
      .innerJoin(member, eq(member.workspaceId, workspace.id))
      .where(and(eq(member.userId, userId), eq(member.active, true)))
      .orderBy(workspace.name),
  );
}

export function requirePermission(access: Access, permission: Permission): void {
  if (!may(access.member.role, permission)) throw new Refusal("forbidden");
}

export function inAccess<T>(access: Access, work: (tx: Tx) => Promise<T>): Promise<T> {
  return inWorkspace(access.workspace.id, work);
}
