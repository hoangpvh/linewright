import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { listAudit } from "@/server/services/listings";
import { FORMER_MEMBER } from "@/server/services/people";
import { first, openPage } from "@/server/web";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";
import { When } from "@/ui/when";

const PAGE = 50;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("audit"))("title") };
}

export default async function AuditPage({ params, searchParams }: PageProps<"/w/[slug]/settings/log">) {
  const { base, zone, read } = await openPage(params);
  const page = Math.max(0, Number(first((await searchParams).page)) || 0);
  const t = await getTranslations("audit");
  const common = await getTranslations("common");
  const found = await read((tx) => listAudit(tx, PAGE + 1, page * PAGE));
  const entries = found.slice(0, PAGE);
  const who = (name: string | null) =>
    name === null ? t("system") : name === FORMER_MEMBER ? t("former") : name;
  const link = "font-semibold underline";
  return (
    <>
      <PageHead title={t("title")} />
      <Panel flush>
        {entries.length ? (
          <table className="data">
            <thead>
              <tr>
                <th>{common("time")}</th>
                <th>{common("by")}</th>
                <th>{t("action")}</th>
                <th>{t("subject")}</th>
                <th>{t("details")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="whitespace-nowrap">
                    <When at={entry.at} zone={zone} style="seconds" />
                  </td>
                  <td>{who(entry.member)}</td>
                  <td>{t(`actions.${entry.action.replace(".", "_")}` as "actions.line_save")}</td>
                  <td>
                    <Code>{entry.subject}</Code>
                  </td>
                  <td className="text-sm break-words text-ink-2">
                    {Object.entries(entry.detail)
                      .filter(([, value]) => value !== null && value !== "")
                      .map(
                        ([key, value]) =>
                          `${key}: ${typeof value === "object" ? JSON.stringify(value) : value}`,
                      )
                      .join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty title={t("empty")} />
        )}
        {(page > 0 || found.length > PAGE) && (
          <nav className="flex justify-between gap-5 border-t border-rule px-5 py-3 text-sm">
            {page > 0 ? (
              <Link className={link} href={`${base}/settings/log?page=${page - 1}`}>
                {t("newer")}
              </Link>
            ) : (
              <span />
            )}
            {found.length > PAGE && (
              <Link className={link} href={`${base}/settings/log?page=${page + 1}`}>
                {t("older")}
              </Link>
            )}
          </nav>
        )}
      </Panel>
    </>
  );
}
