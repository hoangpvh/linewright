import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import type { ReactNode } from "react";
import type { Messages, Namespace } from "./locales";

/** Sends only the texts that client components of a section need, instead of all of them on every page. */
export async function ClientMessages({ of, children }: { of: Namespace[]; children: ReactNode }) {
  const all = (await getMessages()) as Messages;
  const messages = Object.fromEntries(of.map((namespace) => [namespace, all[namespace]]));
  return <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>;
}
