"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { currentUser } from "@/server/access";
import { type ActionResult, answer, parseInput } from "@/server/actions";
import { auth } from "@/server/auth";
import { db } from "@/server/db/client";
import { user as userTable } from "@/server/db/schema";
import { Refusal } from "@/server/errors";
import { text } from "@/server/fields";
import { log } from "@/server/log";
import { deleteAccount } from "@/server/services/people";

async function signedIn() {
  const user = await currentUser();
  if (!user) throw new Refusal("signed_out");
  return user;
}

export async function saveProfile(raw: unknown): Promise<ActionResult> {
  return answer("account.profile", async () => {
    const user = await signedIn();
    const { name } = await parseInput(z.object({ name: text(80) }), raw);
    await db().update(userTable).set({ name }).where(eq(userTable.id, user.id));
    return undefined;
  });
}

export async function removeAccount(raw: unknown): Promise<ActionResult> {
  return answer("account.delete", async () => {
    const user = await signedIn();
    const { password } = await parseInput(
      z.object({ password: z.string("required").min(1, "required") }),
      raw,
    );
    const right = await auth()
      .api.verifyPassword({ body: { password }, headers: await headers() })
      .then(() => true)
      .catch(() => false);
    if (!right) throw new Refusal("wrong_password", {}, "password");
    await deleteAccount(user.id);
    log.info("account.deleted", { userId: user.id });
    return undefined;
  });
}
