"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import type { Messages } from "@/i18n/locales";
import { cx } from "@/ui/cx";

type Section = Exclude<keyof Messages["office"]["nav"], "label">;
const PATHS: Record<Section, string> = {
  overview: "",
  orders: "/orders",
  items: "/items",
  lots: "/lots",
  trace: "/trace",
  repair: "/repair",
  attention: "/attention",
  floor: "/floor",
  people: "/people",
  settings: "/settings",
};

export function Tabs({ slug, counts }: { slug: string; counts: Partial<Record<Section, number>> }) {
  const t = useTranslations("office.nav");
  const path = usePathname();
  const base = `/w/${slug}`;
  const here = useRef<HTMLAnchorElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: on a phone the open tab must scroll into view after each move
  useEffect(() => {
    here.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [path]);
  return (
    <nav aria-label={t("label")} className="overflow-x-auto [scrollbar-width:none]">
      <ul className="flex min-w-max gap-0.5 px-3">
        {(Object.keys(PATHS) as Section[]).map((section) => {
          const target = `${base}${PATHS[section]}`;
          const active =
            section === "overview" ? path === base : path === target || path.startsWith(`${target}/`);
          const count = counts[section];
          return (
            <li key={section}>
              <Link
                ref={active ? here : undefined}
                href={target}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-11 items-center gap-1.5 rounded-t px-3 text-sm font-semibold no-underline",
                  active ? "bg-ground text-ink" : "text-on-steel-2 hover:bg-steel-2 hover:text-on-steel",
                )}
              >
                {t(section)}
                {!!count && (
                  <span className="min-w-5 rounded-sm bg-wait-fill px-1 text-center text-xs font-bold text-ink">
                    {count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
