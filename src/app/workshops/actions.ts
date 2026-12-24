"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { isTimeZone } from "@/domain/shift";
import { currentUser } from "@/server/access";
import { type ActionResult, answer, parseInput } from "@/server/actions";
import { Refusal } from "@/server/errors";
import { text } from "@/server/fields";
import { enforceLimit } from "@/server/rate-limit";
import { createWorkspace } from "@/server/services/workspaces";

const schema = z.object({ name: text(60), timezone: z.string("timezone").refine(isTimeZone, "timezone") });

export async function createWorkshop(raw: unknown): Promise<ActionResult<string>> {
  return answer("workshop.create", async () => {
    const user = await currentUser();
    if (!user) throw new Refusal("signed_out");
    if (user.isAnonymous) throw new Refusal("demo_only");
    const input = await parseInput(schema, raw);
    await enforceLimit("workspace", user.id);
    const created = await createWorkspace({
      ...input,
      locale: await getLocale(),
      owner: { userId: user.id, name: user.name },
    });
    return `/w/${created.slug}`;
  });
}
