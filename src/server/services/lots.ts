import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { type Actor, record } from "../audit";
import type { Tx } from "../db/client";
import { item, lot } from "../db/schema";
import { Refusal } from "../errors";

export type LotInput = { itemId: string; code: string; supplier: string; qtyReceived: string };

export async function createLot(tx: Tx, actor: Actor, input: LotInput): Promise<void> {
  const [material] = await tx
    .select()
    .from(item)
    .where(and(eq(item.id, input.itemId), eq(item.kind, "material"), isNull(item.archivedAt)));
  if (!material) throw new Refusal("unknown_choice", {}, "itemId");
  const [clash] = await tx.select({ id: lot.id }).from(lot).where(eq(lot.code, input.code));
  if (clash) throw new Refusal("code_taken", { code: input.code }, "code");
  await tx.insert(lot).values({ workspaceId: actor.workspaceId, ...input });
  await record(tx, actor, "lot.create", input.code, { item: material.code, qty: input.qtyReceived });
}

export async function blockLot(tx: Tx, actor: Actor, code: string, reason: string): Promise<void> {
  const [blocked] = await tx
    .update(lot)
    .set({ blockedAt: new Date(), blockReason: reason })
    .where(and(eq(lot.code, code), isNull(lot.blockedAt)))
    .returning({ id: lot.id });
  if (!blocked) throw new Refusal("not_found");
  await record(tx, actor, "lot.block", code, { reason });
}

export async function unblockLot(tx: Tx, actor: Actor, code: string): Promise<void> {
  const [found] = await tx
    .update(lot)
    .set({ blockedAt: null, blockReason: null })
    .where(eq(lot.code, code))
    .returning({ id: lot.id });
  if (!found) throw new Refusal("not_found");
  await record(tx, actor, "lot.unblock", code);
}
