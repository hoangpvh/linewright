import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { ClientMessages } from "@/i18n/client-messages";
import { LanguageSwitch } from "@/i18n/language-switch";
import { SearchBox } from "@/office/search-box";
import { Tabs } from "@/office/tabs";
import { currentUser, enterWorkspace, inAccess } from "@/server/access";
import { countAttention } from "@/server/services/attention";
import { openCounts } from "@/server/services/listings";
import { Brand } from "@/ui/brand";
import { Icon } from "@/ui/icons";
import { Mark } from "@/ui/status";

export async function generateMetadata({ params }: LayoutProps<"/w/[slug]">): Promise<Metadata> {
  const { workspace } = await enterWorkspace((await params).slug);
  return { title: { default: workspace.name, template: `%s · ${workspace.name}` }, robots: { index: false } };
}

export default async function OfficeLayout({
  children,
  params,
}: LayoutProps<"/w/[slug]"> & { children: ReactNode }) {
  const { slug } = await params;
  const access = await enterWorkspace(slug);
  const user = await currentUser();
  const t = await getTranslations("office");
  const common = await getTranslations("common");
  const { attention, repairs } = await inAccess(access, async (tx) => ({
    attention: await countAttention(tx),
    repairs: (await openCounts(tx)).repairs,
  }));
  const { workspace } = access;
  return (
    <ClientMessages
      of={[
        "common",
        "office",
        "orders",
        "items",
        "lots",
        "trace",
        "repair",
        "attention",
        "floor",
        "people",
        "settings",
        "print",
        "workshops",
        "scan",
      ]}
    >
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-white focus:p-3"
      >
        {common("skip")}
      </a>
      <header className="bg-steel text-on-steel print:hidden">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 pt-3 pb-2">
          <Link href={`/w/${slug}`} className="no-underline">
            <Brand size="sm" />
          </Link>
          <Link
            href="/workshops"
            title={t("switch")}
            className="mr-auto flex min-w-0 items-center gap-2 border-l border-steel-3 pl-5 font-semibold no-underline hover:underline"
          >
            <span className="truncate">{workspace.name}</span>
          </Link>
          <SearchBox slug={slug} />
          <LanguageSwitch />
          <Link
            href="/account"
            className="flex min-h-9 items-center gap-1.5 text-sm font-semibold no-underline hover:underline"
          >
            <Icon name="person" size={18} />
            <span className="max-w-40 truncate">{access.member.name}</span>
          </Link>
        </div>
        <Tabs slug={slug} counts={{ attention, repair: repairs }} />
      </header>
      {workspace.isDemo && workspace.expiresAt && (
        <DemoBanner expiresAt={workspace.expiresAt} anonymous={Boolean(user?.isAnonymous)} />
      )}
      <main
        id="content"
        className="mx-auto flex max-w-[92rem] flex-col gap-6 px-5 py-8 print:max-w-none print:p-0"
      >
        {children}
      </main>
    </ClientMessages>
  );
}

async function DemoBanner({ expiresAt, anonymous }: { expiresAt: Date; anonymous: boolean }) {
  const t = await getTranslations("office");
  const format = await getFormatter();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-wait-fill bg-wait-soft px-5 py-2 text-sm print:hidden">
      <Mark tone="wait" className="text-wait" />
      <p className="min-w-64 flex-1">{t("demo", { when: format.relativeTime(expiresAt, new Date()) })}</p>
      {anonymous && (
        <Link href="/sign-up" className="font-semibold underline">
          {t("demo_account")}
        </Link>
      )}
    </div>
  );
}
