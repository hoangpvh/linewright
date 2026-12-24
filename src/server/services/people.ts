import "server-only";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { type Actor, record } from "../audit";
import { asUser, db, inWorkspace, rows, type Tx } from "../db/client";
import { invite, member, type Role, user, workspace } from "../db/schema";
import { Refusal } from "../errors";
import { hashToken, randomToken } from "../secrets";
import { badge } from "./workspaces";

const INVITE_DAYS = 7;

export type MemberInput = { name: string; role: Role; badgeCode: string; active: boolean };

async function otherAdmins(tx: Tx, exceptId: string): Promise<number> {
  const others = await tx
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.role, "admin"),
        eq(member.active, true),
        ne(member.id, exceptId),
        sql`${member.userId} is not null`,
      ),
    );
  return others.length;
}

export async function saveMember(
  tx: Tx,
  actor: Actor,
  id: string | null,
  input: MemberInput,
): Promise<string> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`people:${actor.workspaceId}`}, 0))`);
  const badgeCode = input.badgeCode || badge("OP");
  const [clash] = await tx
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.badgeCode, badgeCode), id ? ne(member.id, id) : undefined));
  if (clash) throw new Refusal("code_taken", { code: badgeCode }, "badgeCode");
  const values = { ...input, badgeCode };
  if (id) {
    const [before] = await tx.select().from(member).where(eq(member.id, id));
    if (!before) throw new Refusal("not_found");
    const losesAdmin = before.role === "admin" && before.active && (input.role !== "admin" || !input.active);
    if (losesAdmin && (await otherAdmins(tx, id)) === 0) throw new Refusal("last_admin");
    await tx.update(member).set(values).where(eq(member.id, id));
    if (!input.active) await tx.delete(invite).where(and(eq(invite.memberId, id), isNull(invite.acceptedAt)));
    await record(tx, actor, "member.save", badgeCode, { role: input.role, active: input.active });
    return id;
  }
  const [created] = await tx
    .insert(member)
    .values({ workspaceId: actor.workspaceId, ...values })
    .returning({ id: member.id });
  await record(tx, actor, "member.save", badgeCode, { role: input.role, created: true });
  return created!.id;
}

/** Returns the token once. Only its hash is stored. A new invite replaces the previous one. */
export async function createInvite(tx: Tx, actor: Actor, memberId: string): Promise<string> {
  const [target] = await tx
    .select()
    .from(member)
    .where(and(eq(member.id, memberId), eq(member.active, true)));
  if (!target) throw new Refusal("not_found");
  if (target.userId) throw new Refusal("already_joined");
  const secret = randomToken();
  await tx.delete(invite).where(eq(invite.memberId, memberId));
  await tx.insert(invite).values({
    workspaceId: actor.workspaceId,
    memberId,
    tokenHash: hashToken(secret),
    expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
  });
  await record(tx, actor, "member.invite", target.badgeCode, { role: target.role });
  return `${actor.workspaceId}.${secret}`;
}

function openInvite(token: string): { workspaceId: string; tokenHash: string } | null {
  const [workspaceId, secret] = token.split(".", 2);
  if (!workspaceId || !secret || !/^[0-9a-f-]{36}$/.test(workspaceId)) return null;
  return { workspaceId, tokenHash: hashToken(secret) };
}

const usable = (tokenHash: string) =>
  and(
    eq(invite.tokenHash, tokenHash),
    isNull(invite.acceptedAt),
    sql`${invite.expiresAt} > now()`,
    eq(member.active, true),
    isNull(member.userId),
  );

export async function readInvite(token: string) {
  const parsed = openInvite(token);
  if (!parsed) return null;
  return inWorkspace(parsed.workspaceId, async (tx) => {
    const [found] = await tx
      .select({ workspace: workspace.name, slug: workspace.slug, name: member.name, role: member.role })
      .from(invite)
      .innerJoin(member, eq(member.id, invite.memberId))
      .innerJoin(workspace, eq(workspace.id, invite.workspaceId))
      .where(usable(parsed.tokenHash));
    return found ?? null;
  });
}

export async function acceptInvite(token: string, userId: string): Promise<string> {
  const parsed = openInvite(token);
  if (!parsed) throw new Refusal("invite_used");
  return inWorkspace(parsed.workspaceId, async (tx) => {
    const [found] = await tx
      .select({ inviteId: invite.id, member, slug: workspace.slug })
      .from(invite)
      .innerJoin(member, eq(member.id, invite.memberId))
      .innerJoin(workspace, eq(workspace.id, invite.workspaceId))
      .where(usable(parsed.tokenHash))
      .for("update", { of: invite });
    if (!found) throw new Refusal("invite_used");
    const [already] = await tx.select({ id: member.id }).from(member).where(eq(member.userId, userId));
    if (already) throw new Refusal("already_member");
    await tx.update(member).set({ userId }).where(eq(member.id, found.member.id));
    await tx.update(invite).set({ acceptedAt: new Date() }).where(eq(invite.id, found.inviteId));
    await record(
      tx,
      { workspaceId: parsed.workspaceId, memberId: found.member.id },
      "member.join",
      found.member.badgeCode,
      {
        role: found.member.role,
      },
    );
    return found.slug;
  });
}

export const FORMER_MEMBER = "—";

/**
 * Deletes a login. Workshops keep their production history, but the person's name is removed from it.
 * The only admin of a workshop has to hand it over or delete it first.
 */
export async function deleteAccount(userId: string): Promise<void> {
  const memberships = await asUser(userId, (tx) =>
    tx
      .select({
        id: member.id,
        workspaceId: member.workspaceId,
        name: workspace.name,
        isDemo: workspace.isDemo,
        role: member.role,
        active: member.active,
      })
      .from(member)
      .innerJoin(workspace, eq(workspace.id, member.workspaceId))
      .where(eq(member.userId, userId)),
  );
  for (const m of memberships) {
    if (m.isDemo || m.role !== "admin" || !m.active) continue;
    const others = await inWorkspace(m.workspaceId, (tx) => otherAdmins(tx, m.id));
    if (!others) throw new Refusal("sole_admin", { workspace: m.name });
  }
  for (const m of memberships) {
    await inWorkspace(m.workspaceId, async (tx) => {
      if (m.isDemo) {
        await tx.delete(workspace).where(eq(workspace.id, m.workspaceId));
        return;
      }
      await tx
        .update(member)
        .set({ userId: null, name: FORMER_MEMBER, active: false, badgeCode: badge("ST") })
        .where(eq(member.id, m.id));
      await record(tx, { workspaceId: m.workspaceId, memberId: m.id }, "member.leave", FORMER_MEMBER);
    });
  }
  await db().delete(user).where(eq(user.id, userId));
}

export type Person = {
  id: string;
  name: string;
  role: Role;
  badgeCode: string;
  active: boolean;
  hasLogin: boolean;
  email: string | null;
  invited: boolean;
};

export async function listPeople(tx: Tx): Promise<Person[]> {
  return rows<Person>(
    tx,
    sql`
    select m.id, m.name, m.role, m.badge_code as "badgeCode", m.active, m.user_id is not null as "hasLogin",
      case when u.is_anonymous then null else u.email end as email,
      exists (select 1 from invite i where i.member_id = m.id and i.accepted_at is null and i.expires_at > now()) as invited
    from member m left join "user" u on u.id = m.user_id
    where m.name <> ${FORMER_MEMBER}
    order by m.active desc, array_position(array['admin','planner','line_leader','operator'], m.role), m.name`,
  );
}
