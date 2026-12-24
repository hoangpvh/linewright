import "server-only";
import { enterWorkspace, inAccess, may, type Permission } from "./access";
import { actorOf } from "./actions";
import type { Tx } from "./db/client";

/** What every office page needs: who is asking, what they may do, and one consistent read. */
export async function openPage(params: Promise<{ slug: string }>) {
  const { slug } = await params;
  const access = await enterWorkspace(slug);
  return {
    slug,
    base: `/w/${slug}`,
    access,
    actor: actorOf(access),
    zone: access.workspace.timezone,
    can: (permission: Permission) => may(access.member.role, permission),
    read: <T>(work: (tx: Tx) => Promise<T>) => inAccess(access, work),
  };
}

export function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
