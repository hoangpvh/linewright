"use server";

import { z } from "zod";
import { type ActionResult, change } from "@/server/actions";
import { roles } from "@/server/db/schema";
import { env } from "@/server/env";
import { id, optionalCode, text } from "@/server/fields";
import { createInvite, saveMember } from "@/server/services/people";

const personInput = z.object({
  name: text(80),
  role: z.enum(roles, "choose"),
  badgeCode: optionalCode(),
  active: z
    .literal("on")
    .optional()
    .transform((value) => value === "on"),
});

export async function storePerson(
  slug: string,
  personId: string | null,
  raw: unknown,
): Promise<ActionResult<string>> {
  return change("member.save", "people.manage", slug, personInput, raw, ({ tx, actor, input }) =>
    saveMember(tx, actor, personId, input),
  );
}

export async function invitePerson(slug: string, personId: string): Promise<ActionResult<string>> {
  return change("member.invite", "people.manage", slug, id(), personId, async ({ tx, actor, input }) => {
    const token = await createInvite(tx, actor, input);
    return new URL(`/invite/${token}`, env().APP_URL).href;
  });
}
