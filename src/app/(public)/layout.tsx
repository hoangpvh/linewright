import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { product } from "@/config/product";
import { ClientMessages } from "@/i18n/client-messages";
import { LanguageSwitch } from "@/i18n/language-switch";
import { currentUser } from "@/server/access";
import { Brand } from "@/ui/brand";

export default async function PublicLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations("public");
  const common = await getTranslations("common");
  const landing = await getTranslations("landing");
  const user = await currentUser();
  return (
    <ClientMessages of={["common", "auth", "validation", "errors", "landing", "scan"]}>
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3"
      >
        {common("skip")}
      </a>
      <div className="flex min-h-dvh flex-col">
        <header className="bg-steel text-on-steel">
          <nav
            aria-label={t("nav")}
            className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3 sm:gap-x-6"
          >
            <Link href="/" aria-label={`${product.name}, ${t("home")}`} className="mr-auto no-underline">
              <Brand />
            </Link>
            <LanguageSwitch />
            <Link
              href={user ? "/workshops" : "/sign-in"}
              className="inline-flex min-h-9 items-center rounded border border-on-steel-2 px-3 text-sm font-semibold no-underline hover:border-on-steel hover:bg-steel-2"
            >
              {user ? landing("workshops") : landing("sign_in")}
            </Link>
          </nav>
        </header>
        <main id="content" className="flex-1">
          {children}
        </main>
        <footer className="border-t border-rule">
          <div className="mx-auto flex max-w-7xl flex-wrap gap-x-6 gap-y-2 px-5 py-6 text-sm text-ink-2">
            <p className="mr-auto">{t("footer.note")}</p>
            <Link href="/pair">{t("footer.pair")}</Link>
            <Link href="/privacy">{t("footer.privacy")}</Link>
            <Link href="/terms">{t("footer.terms")}</Link>
            <a href={product.repository}>{t("footer.source")}</a>
          </div>
        </footer>
      </div>
    </ClientMessages>
  );
}
