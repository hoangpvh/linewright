import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { product } from "@/config/product";
import { env } from "@/server/env";

type Page = "privacy" | "terms";
const UPDATED = new Date("2026-12-24T00:00:00Z");

export async function LegalPage({ page, sections }: { page: Page; sections: Record<string, string[]> }) {
  const t = await getTranslations("legal");
  const format = await getFormatter();
  const text = (key: string) =>
    t.rich(`${page}.${key}` as "privacy.s4.a", {
      errorReports: env().SENTRY_DSN ? "yes" : "no",
      privacy: (chunks) => (
        <Link href="/privacy" className="underline">
          {chunks}
        </Link>
      ),
    });
  return (
    <article className="prose-page mx-auto px-5 py-14">
      <h1 className="text-5xl">{t(`${page}.title`)}</h1>
      <p className="text-sm text-ink-3">
        {t("updated", { date: format.dateTime(UPDATED, { dateStyle: "long" }) })}
      </p>
      <p className="text-lg">{t(`${page}.intro`, { product: product.name })}</p>
      {Object.entries(sections).map(([section, paragraphs]) => (
        <section key={section}>
          <h2>{text(`${section}.t`)}</h2>
          {paragraphs.length > 1 ? (
            <ul>
              {paragraphs.map((p) => (
                <li key={p} className="mt-2">
                  {text(`${section}.${p}`)}
                </li>
              ))}
            </ul>
          ) : (
            <p>{text(`${section}.${paragraphs[0]}`)}</p>
          )}
        </section>
      ))}
      <p className="mt-10 border-t border-rule pt-5">{t("contact", { email: env().CONTACT_EMAIL })}</p>
    </article>
  );
}
