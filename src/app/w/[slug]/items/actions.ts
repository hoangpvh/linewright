"use server";

import { z } from "zod";
import { type ActionResult, change } from "@/server/actions";
import { itemKinds, stepKinds } from "@/server/db/schema";
import { code, decimal, id, text, whole } from "@/server/fields";
import { archiveItem, saveBom, saveItem, saveRoute } from "@/server/services/master";

const itemInput = z.object({
  code: code(),
  name: text(80),
  kind: z.enum(itemKinds, "choose"),
  unit: text(12),
  roundingStep: decimal({ above: 0 }).default("1"),
  reworkLimit: whole(0, 20).default(3),
});

/** Resolves with the code, because it is part of the address of the page. */
export async function storeItem(
  slug: string,
  itemId: string | null,
  raw: unknown,
): Promise<ActionResult<string>> {
  return change("item.save", "master.manage", slug, itemInput, raw, async ({ tx, actor, input }) => {
    await saveItem(tx, actor, itemId, input);
    return input.code;
  });
}

export async function retireItem(slug: string, itemId: string): Promise<ActionResult<void>> {
  return change("item.archive", "master.manage", slug, id(), itemId, ({ tx, actor, input }) =>
    archiveItem(tx, actor, input),
  );
}

const bomInput = z.object({
  itemId: id(),
  lines: z
    .array(z.object({ componentId: id(), qtyPer: decimal({ above: 0 }), scrapPct: decimal({ below: 100 }) }))
    .max(200),
});

export async function storeBom(slug: string, raw: unknown): Promise<ActionResult<number>> {
  return change("bom.save", "master.manage", slug, bomInput, raw, ({ tx, actor, input }) =>
    saveBom(tx, actor, input.itemId, input.lines),
  );
}

const routeInput = z.object({
  itemId: id(),
  lineId: id(),
  steps: z
    .array(
      z.object({
        name: text(60),
        kind: z.enum(stepKinds, "choose"),
        cycleSeconds: whole(1, 86_400),
        stationIds: z.array(z.uuid()).max(50),
        materialIds: z.array(z.uuid()).max(100),
      }),
    )
    .max(50),
});

export async function storeRoute(slug: string, raw: unknown): Promise<ActionResult<number>> {
  return change("route.save", "master.manage", slug, routeInput, raw, ({ tx, actor, input }) =>
    saveRoute(tx, actor, input.itemId, input.lineId, input.steps),
  );
}
