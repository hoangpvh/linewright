import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { SettleScan } from "@/office/quality-forms";
import { listAttention } from "@/server/services/attention";
import { openPage } from "@/server/web";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";
import { explainReason } from "@/ui/scan-reason";
import { Status } from "@/ui/status";
import { timeText } from "@/ui/when";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("attention"))("title") };
}

export default async function AttentionPage({ params }: PageProps<"/w/[slug]/attention">) {
  const { slug, base, zone, can, read } = await openPage(params);
  const t = await getTranslations("attention");
  const reasons = await getTranslations("scan.reasons");
  const types = await getTranslations("scan.types");
  const format = await getFormatter();
  const scans = await read(listAttention);
  const decide = can("quality.decide");
  return (
    <>
      <PageHead title={t("title")} note={t("note")} />
      <Panel flush>
        {scans.length ? (
          <ul>
            {scans.map((item) => {
              const held = item.outcome === "held";
              const reason = explainReason(reasons, item.reason, item.detail);
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 border-b border-rule px-5 py-4 last:border-b-0"
                >
                  <div className="min-w-0 max-w-[75ch]">
                    <p className="flex flex-wrap items-center gap-x-4">
                      <Code className="text-lg font-bold">{item.code}</Code>
                      <Status tone={held ? "wait" : "stop"}>{held ? t("held") : t("refused")}</Status>
                    </p>
                    <p className="mt-1 font-semibold">{reason.title}</p>
                    <p className="text-ink-2">{reason.body}</p>
                    {held && <p className="text-ink-2">{t("held_note")}</p>}
                    <p className="mt-1 text-sm text-ink-3">
                      {t("where", {
                        type: types(item.type),
                        station: item.station,
                        when: timeText(format, zone, item.occurredAt, "seconds"),
                      })}
                      {item.operator && ` ${t("by", { name: item.operator })}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    {item.isUnit && (
                      <Link href={`${base}/units/${item.code}`} className="font-semibold underline">
                        {t("unit")}
                      </Link>
                    )}
                    {decide && <SettleScan slug={slug} id={item.id} held={held} />}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <Empty title={t("empty")}>{t("empty_note")}</Empty>
        )}
      </Panel>
    </>
  );
}
