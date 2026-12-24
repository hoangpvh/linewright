"use server";

import { z } from "zod";
import { type ActionResult, change } from "@/server/actions";
import { day, id, whole } from "@/server/fields";
import { closeOrder, createOrder, deleteOrder, releaseOrder, updateOrder } from "@/server/services/orders";

const input = z.object({ itemId: id(), lineId: id(), qty: whole(1, 5000), dueDate: day() });
const nothing = z.undefined();

export async function saveOrder(
  slug: string,
  code: string | null,
  raw: unknown,
): Promise<ActionResult<string>> {
  return change("order.save", "orders.manage", slug, input, raw, async ({ tx, actor, access, input }) => {
    if (code) {
      await updateOrder(tx, actor, code, input);
      return code;
    }
    return createOrder(tx, actor, access.workspace.timezone, input);
  });
}

export async function release(slug: string, code: string): Promise<ActionResult<void>> {
  return change("order.release", "orders.manage", slug, nothing, undefined, ({ tx, actor }) =>
    releaseOrder(tx, actor, code),
  );
}

export async function close(slug: string, code: string): Promise<ActionResult<number>> {
  return change("order.close", "orders.manage", slug, nothing, undefined, ({ tx, actor }) =>
    closeOrder(tx, actor, code),
  );
}

export async function removeDraft(slug: string, code: string): Promise<ActionResult<void>> {
  return change("order.delete", "orders.manage", slug, nothing, undefined, ({ tx, actor }) =>
    deleteOrder(tx, actor, code),
  );
}
