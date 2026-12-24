import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SignOut } from "@/auth/sign-out";
import { ClientMessages } from "@/i18n/client-messages";
import { LanguageSwitch } from "@/i18n/language-switch";
import { requireUser } from "@/server/access";
import { Brand } from "@/ui/brand";

export async function PersonalLayout({ children }: { children: ReactNode }) {
  await requireUser();
  const t = await getTranslations("workshops");
  const link = "inline-flex min-h-9 items-center text-sm font-semibold no-underline hover:underline";
  return (
    <ClientMessages of={["common", "workshops", "account", "auth", "errors", "validation"]}>
      <header className="bg-steel text-on-steel">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3">
          <Link href="/" className="mr-auto no-underline">
            <Brand size="sm" />
          </Link>
          <Link href="/workshops" className={link}>
            {t("title")}
          </Link>
          <Link href="/account" className={link}>
            {t("account")}
          </Link>
          <LanguageSwitch />
          <SignOut className={link} />
        </div>
      </header>
      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-5 py-10">{children}</main>
    </ClientMessages>
  );
}
