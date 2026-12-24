"use server";

import { getLocale } from "next-intl/server";
import { z } from "zod";
import { type ActionResult, change } from "@/server/actions";
import { loadExample } from "@/server/services/example";

export async function addExample(slug: string): Promise<ActionResult> {
  const locale = await getLocale();
  return change("example.load", "master.manage", slug, z.undefined(), undefined, async ({ tx, actor }) => {
    await loadExample(tx, actor, locale);
    return undefined;
  });
}
