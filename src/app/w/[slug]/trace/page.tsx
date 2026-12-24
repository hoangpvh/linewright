import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { classify } from "@/domain/codes";
import type { UnitStatus } from "@/server/db/schema";
import { type Match, search } from "@/server/services/trace";
import { first, openPage } from "@/server/web";
import { Button } from "@/ui/button";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";

const PATHS = { unit: "units", lot: "lots", order: "orders" } as const;
const GROUPS = ["unit", "lot", "order"] as const;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("trace"))("title") };
}

export default async function TracePage({ params, searchParams }: PageProps<"/w/[slug]/trace">) {
  const { base, read } = await openPage(params);
  const text = (first((await searchParams).q) ?? "").trim().slice(0, 60);
  const scanned = classify(text);
  const term = "code" in scanned ? scanned.code : text;
  const matches = term ? await read((tx) => search(tx, term)) : [];
  const address = (match: Match) => `${base}/${PATHS[match.kind]}/${match.code}`;
  const exact = matches.find((m) => m.code === term.toUpperCase());
  if (exact) redirect(address(exact));
  const t = await getTranslations("trace");
  const common = await getTranslations("common");
  const label = (match: Match) =>
    match.kind === "unit" ? common(`unit_status.${match.label as UnitStatus}`) : match.label;
  return (
    <>
      <PageHead title={t("title")} note={t("note")} />
      <form action={`${base}/trace`} className="flex max-w-xl items-end gap-2">
        <label className="flex-1 text-sm font-semibold">
          {t("label")}
          <input
            name="q"
            type="search"
            defaultValue={text}
            autoComplete="off"
            // biome-ignore lint/a11y/noAutofocus: a scanner types into this field, and it is the only thing on the page
            autoFocus
            className="control mt-1.5 font-code uppercase"
          />
        </label>
        <Button type="submit">{t("button")}</Button>
      </form>
      {text && !matches.length && (
        <Panel>
          <Empty title={t("nothing", { text })}>{t("nothing_note")}</Empty>
        </Panel>
      )}
      {GROUPS.map((kind) => {
        const group = matches.filter((m) => m.kind === kind);
        return (
          group.length > 0 && (
            <Panel key={kind} title={t(`groups.${kind}`)} flush>
              <ul>
                {group.map((match) => (
                  <li key={match.code} className="border-t border-rule">
                    <Link
                      href={address(match)}
                      className="flex min-h-12 flex-wrap items-center gap-x-6 px-5 py-2 no-underline hover:bg-sheet"
                    >
                      <Code className="min-w-48 font-bold">{match.code}</Code>
                      <span className="text-ink-2">{label(match)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )
        );
      })}
    </>
  );
}
