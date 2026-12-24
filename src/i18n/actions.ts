"use server";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { currentUser } from "@/server/access";
import { db } from "@/server/db/client";
import { user } from "@/server/db/schema";
import { LOCALE_COOKIE, toLocale } from "./locales";

export async function chooseLocale(value: string): Promise<void> {
  const locale = toLocale(value);
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  const person = await currentUser();
  if (person) await db().update(user).set({ locale }).where(eq(user.id, person.id));
}
