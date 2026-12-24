"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { getLocale } from "next-intl/server";
import { isTimeZone } from "@/domain/shift";
import { currentUser, listWorkspaces } from "@/server/access";
import { type ActionResult, answer } from "@/server/actions";
import { auth } from "@/server/auth";
import { log } from "@/server/log";
import { clientIp, enforceLimit } from "@/server/rate-limit";
import { createDemo, demoIsStale } from "@/server/services/demo";
import { purgeExpired } from "@/server/services/housekeeping";
import { deleteWorkspace } from "@/server/services/workspaces";

/** Opens the visitor's demo, or builds one. A visitor without an account gets a temporary, anonymous login. */
export async function openDemo(timezone: string): Promise<ActionResult<string>> {
  return answer("demo.open", async () => {
    const requestHeaders = await headers();
    const user = await currentUser();
    const existing = user && (await listWorkspaces(user.id)).find((w) => w.isDemo);
    if (existing && !(await demoIsStale(existing.id))) return `/w/${existing.slug}`;
    await enforceLimit("demo", clientIp(requestHeaders), "too_many_demos");
    if (existing) await deleteWorkspace(existing.id);
    const userId = user?.id ?? (await auth().api.signInAnonymous({ headers: requestHeaders }))!.user.id;
    const demo = await createDemo(
      userId,
      await getLocale(),
      isTimeZone(timezone) ? timezone : "Asia/Ho_Chi_Minh",
    );
    after(() => purgeExpired().catch((error) => log.error("housekeeping.failed", error)));
    return `/w/${demo.slug}`;
  });
}
