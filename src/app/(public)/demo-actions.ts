"use server";

import { headers } from "next/headers";
import { getLocale } from "next-intl/server";
import { isTimeZone } from "@/domain/shift";
import { currentUser, listWorkspaces } from "@/server/access";
import { type ActionResult, answer } from "@/server/actions";
import { auth } from "@/server/auth";
import { clientIp, enforceLimit } from "@/server/rate-limit";
import { createDemo } from "@/server/services/demo";
import { purgeExpired } from "@/server/services/housekeeping";

/** Opens the visitor's demo, or builds one. A visitor without an account gets a temporary, anonymous login. */
export async function openDemo(timezone: string): Promise<ActionResult<string>> {
  return answer("demo.open", async () => {
    const requestHeaders = await headers();
    const user = await currentUser();
    if (user) {
      const existing = (await listWorkspaces(user.id)).find((w) => w.isDemo);
      if (existing) return `/w/${existing.slug}`;
    }
    await enforceLimit("demo", clientIp(requestHeaders));
    const userId = user?.id ?? (await auth().api.signInAnonymous({ headers: requestHeaders }))!.user.id;
    const demo = await createDemo(
      userId,
      await getLocale(),
      isTimeZone(timezone) ? timezone : "Asia/Ho_Chi_Minh",
    );
    void purgeExpired().catch(() => {});
    return `/w/${demo.slug}`;
  });
}
