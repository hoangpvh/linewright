"use server";

import { z } from "zod";
import { type ActionResult, change } from "@/server/actions";
import { code, decimal, id, optionalText, text } from "@/server/fields";
import { blockLot, createLot, unblockLot } from "@/server/services/lots";

const lotInput = z.object({
  itemId: id(),
  code: code(),
  supplier: optionalText(80),
  qtyReceived: decimal({ above: 0 }),
});

export async function registerLot(slug: string, raw: unknown): Promise<ActionResult<string>> {
  return change("lot.create", "lots.manage", slug, lotInput, raw, async ({ tx, actor, input }) => {
    await createLot(tx, actor, input);
    return input.code;
  });
}

const blockInput = z.object({ code: code(), reason: text(120) });

export async function block(slug: string, raw: unknown): Promise<ActionResult<void>> {
  return change("lot.block", "lots.manage", slug, blockInput, raw, ({ tx, actor, input }) =>
    blockLot(tx, actor, input.code, input.reason),
  );
}

export async function unblock(slug: string, lotCode: string): Promise<ActionResult<void>> {
  return change("lot.unblock", "lots.manage", slug, code(), lotCode, ({ tx, actor, input }) =>
    unblockLot(tx, actor, input),
  );
}
