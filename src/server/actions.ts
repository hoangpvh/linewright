import "server-only";
import { getTranslations } from "next-intl/server";
import type { z } from "zod";
import { type Access, currentUser, findAccess, inAccess, type Permission, requirePermission } from "./access";
import type { Actor } from "./audit";
import type { Tx } from "./db/client";
import { Refusal, violatedConstraint } from "./errors";
import { log } from "./log";

export type ActionResult<T = undefined> =
  { ok: true; data: T } | { ok: false; message: string; fields: Record<string, string> };

/** Turns expected refusals into a sentence for the person. Everything else is logged and answered in general terms. */
export async function answer<T>(name: string, work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    const t = await getTranslations("errors");
    if (error instanceof Refusal) {
      const message = t(error.key, error.detail as never);
      return { ok: false, message, fields: error.field ? { [error.field]: message } : {} };
    }
    if (error instanceof InvalidInput) return { ok: false, message: t("check_fields"), fields: error.fields };
    if (violatedConstraint(error)) return { ok: false, message: t("changed_meanwhile"), fields: {} };
    log.error("action.failed", error, { action: name });
    return { ok: false, message: t("unexpected"), fields: {} };
  }
}

class InvalidInput extends Error {
  constructor(readonly fields: Record<string, string>) {
    super("invalid input");
  }
}

export async function parseInput<S extends z.ZodType>(schema: S, raw: unknown): Promise<z.output<S>> {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const t = await getTranslations("validation");
  const fields: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const path = issue.path.join(".");
    if (fields[path]) continue;
    const limits = issue as { minimum?: number; maximum?: number };
    const values = { min: Number(limits.minimum ?? 0), max: Number(limits.maximum ?? 0) };
    fields[path] = t.has(issue.message as never) ? t(issue.message as never, values as never) : t("invalid");
  }
  throw new InvalidInput(fields);
}

export type Context<I> = { tx: Tx; actor: Actor; access: Access; input: I };

export function actorOf(access: Access): Actor {
  return { workspaceId: access.workspace.id, memberId: access.member.id };
}

export async function accessFor(slug: string, permission: Permission): Promise<Access> {
  const user = await currentUser();
  const access = user && (await findAccess(user.id, slug));
  if (!access) throw new Refusal("signed_out");
  requirePermission(access, permission);
  return access;
}

/** The only way a page changes a workshop: check the role, check the input, then do it in one transaction. */
export function change<S extends z.ZodType, T>(
  name: string,
  permission: Permission,
  slug: string,
  schema: S,
  raw: unknown,
  work: (context: Context<z.output<S>>) => Promise<T>,
): Promise<ActionResult<T>> {
  return answer(name, async () => {
    const access = await accessFor(slug, permission);
    const input = await parseInput(schema, raw);
    return inAccess(access, (tx) => work({ tx, actor: actorOf(access), access, input }));
  });
}
