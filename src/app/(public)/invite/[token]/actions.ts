"use server";

import { currentUser } from "@/server/access";
import { type ActionResult, answer } from "@/server/actions";
import { Refusal } from "@/server/errors";
import { enforceLimit } from "@/server/rate-limit";
import { acceptInvite } from "@/server/services/people";

export async function joinWorkshop(token: string): Promise<ActionResult<string>> {
  return answer("invite.accept", async () => {
    const user = await currentUser();
    if (!user || user.isAnonymous) throw new Refusal("signed_out");
    await enforceLimit("invite", user.id);
    return `/w/${await acceptInvite(token, user.id)}`;
  });
}
