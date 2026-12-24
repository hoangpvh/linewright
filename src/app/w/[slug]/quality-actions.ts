"use server";

import { z } from "zod";
import { inAccess } from "@/server/access";
import { type ActionResult, accessFor, actorOf, answer, change, parseInput } from "@/server/actions";
import { code, id, optionalText, text, whole } from "@/server/fields";
import { resolveAttention } from "@/server/services/attention";
import { returnToLine, scrapUnit, sendToRepair } from "@/server/services/quality";
import { completeOrderIfDone } from "@/server/services/scanning";

type Done = Promise<ActionResult<void>>;

const defectInput = z.object({ serial: code(), defectCodeId: id(), note: optionalText(200) });

export async function reportDefect(slug: string, raw: unknown): Done {
  return change("unit.repair", "quality.decide", slug, defectInput, raw, async ({ tx, actor, input }) => {
    await sendToRepair(tx, actor, input.serial, input.defectCodeId, input.note || null);
  });
}

const reworkInput = z.object({ serial: code(), returnSeq: whole(1, 1000), cause: text(200) });

export async function backToLine(slug: string, raw: unknown): Done {
  return change("unit.rework", "quality.decide", slug, reworkInput, raw, async ({ tx, actor, input }) => {
    await returnToLine(tx, actor, input.serial, input.returnSeq, input.cause);
  });
}

const scrapInput = z.object({ serial: code(), cause: text(200) });

export async function scrap(slug: string, raw: unknown): Done {
  return answer("unit.scrap", async () => {
    const access = await accessFor(slug, "quality.decide");
    const { serial, cause } = await parseInput(scrapInput, raw);
    const orderId = await inAccess(access, (tx) => scrapUnit(tx, actorOf(access), serial, cause));
    await completeOrderIfDone(access.workspace.id, orderId);
  });
}

export async function settleScan(slug: string, scanId: string): Done {
  return change("scan.settle", "quality.decide", slug, id(), scanId, ({ tx, actor, input }) =>
    resolveAttention(tx, actor, input),
  );
}
