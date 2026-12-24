"use server";

import { z } from "zod";
import { isTimeZone } from "@/domain/shift";
import { type ActionResult, accessFor, answer, change, parseInput } from "@/server/actions";
import { Refusal } from "@/server/errors";
import { text } from "@/server/fields";
import { deleteWorkspace, updateWorkspace } from "@/server/services/workspaces";

const workshopInput = z.object({
  name: text(60),
  timezone: z.string("timezone").refine(isTimeZone, "timezone"),
});

export async function storeWorkshop(slug: string, raw: unknown): Promise<ActionResult<void>> {
  return change("workspace.update", "workspace.manage", slug, workshopInput, raw, ({ tx, actor, input }) =>
    updateWorkspace(tx, actor, input),
  );
}

export async function removeWorkshop(slug: string, raw: unknown): Promise<ActionResult<void>> {
  return answer("workspace.delete", async () => {
    const { workspace } = await accessFor(slug, "workspace.manage");
    const { name } = await parseInput(z.object({ name: text(60) }), raw);
    if (name !== workspace.name) throw new Refusal("name_mismatch", {}, "name");
    await deleteWorkspace(workspace.id);
  });
}
