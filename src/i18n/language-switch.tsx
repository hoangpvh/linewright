"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { cx } from "@/ui/cx";
import { chooseLocale } from "./actions";
import { type Locale, locales } from "./locales";

const NAMES: Record<Locale, { short: string; full: string }> = {
  en: { short: "EN", full: "English" },
  vi: { short: "VI", full: "Tiếng Việt" },
};

export function LanguageSwitch({ full, className }: { full?: boolean; className?: string }) {
  const t = useTranslations("common");
  const current = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <fieldset disabled={pending} className={cx("flex items-center gap-1", className)}>
      <legend className="sr-only">{t("language")}</legend>
      {locales.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === current}
          aria-label={full ? undefined : `${NAMES[locale].short}, ${NAMES[locale].full}`}
          onClick={() =>
            startTransition(async () => {
              await chooseLocale(locale);
              router.refresh();
            })
          }
          className={cx(
            "min-h-9 rounded border px-2.5 text-sm font-semibold",
            locale === current ? "border-current" : "border-transparent opacity-75 hover:opacity-100",
          )}
        >
          {full ? NAMES[locale].full : NAMES[locale].short}
        </button>
      ))}
    </fieldset>
  );
}
