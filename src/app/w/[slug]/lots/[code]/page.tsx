import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { BlockLot, UnblockLot } from "@/office/lot-forms";
import { Pages } from "@/office/pages";
import { UnitStatusTag } from "@/office/status-tags";
import type { UnitStatus } from "@/server/db/schema";
import { traceLot, unitsWithLot } from "@/server/services/trace";
import { first, openPage } from "@/server/web";
import { buttonClass, LinkButton } from "@/ui/button";
import { Code, Facts, PageHead, Panel } from "@/ui/layout";
import { Notice, Status } from "@/ui/status";
import { When } from "@/ui/when";

const PAGE = 50;

export async function generateMetadata({ params }: PageProps<"/w/[slug]/lots/[code]">): Promise<Metadata> {
  return { title: decodeURIComponent((await params).code) };
}

export default async function LotPage({ params, searchParams }: PageProps<"/w/[slug]/lots/[code]">) {
  const { slug, base, zone, can, read } = await openPage(params);
  const code = decodeURIComponent((await params).code);
  const page = Math.max(0, Number(first((await searchParams).page)) || 0);
  const data = await read(async (tx) => {
    const lot = await traceLot(tx, code);
    return lot && { lot, units: await unitsWithLot(tx, lot.id, { limit: PAGE, offset: page * PAGE }) };
  });
  if (!data) notFound();
  const { lot, units } = data;
  const t = await getTranslations("lots");
  const common = await getTranslations("common");
  const format = await getFormatter();
  const amount = (value: string) =>
    `${format.number(Number(value), { maximumFractionDigits: 4 })} ${lot.unit}`;
  return (
    <>
      <PageHead
        title={
          <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Code>{lot.code}</Code>
            <Status tone={lot.blocked ? "stop" : "pass"}>{lot.blocked ? t("blocked") : t("ok")}</Status>
          </span>
        }
        note={`${lot.itemCode} – ${lot.itemName}`}
      >
        <LinkButton look="line" href={`${base}/print/lot?code=${lot.code}`}>
          {t("print")}
        </LinkButton>
        {can("lots.manage") &&
          (lot.blocked ? (
            <UnblockLot slug={slug} code={lot.code} />
          ) : (
            <BlockLot slug={slug} code={lot.code} />
          ))}
      </PageHead>
      {lot.blocked && (
        <Notice tone="stop" title={t("blocked")}>
          {lot.blockReason}
        </Notice>
      )}
      <Panel>
        <Facts
          items={[
            [
              common("material"),
              <Link key="item" href={`${base}/items/${lot.itemCode}`}>
                <Code>{lot.itemCode}</Code>
              </Link>,
            ],
            [t("supplier"), lot.supplier || "–"],
            [t("received"), amount(lot.qtyReceived)],
            [t("used"), amount(lot.used)],
            [t("received_at"), <When key="at" at={lot.receivedAt} zone={zone} style="full" />],
            [t("loaded_at"), lot.loadedAt.length ? <Code key="loaded">{lot.loadedAt.join(", ")}</Code> : "–"],
          ]}
        />
      </Panel>
      <Panel
        title={t("units_title", { n: lot.total })}
        flush
        actions={
          lot.total > 0 && (
            <a className={buttonClass("line", "sm")} href={`${base}/lots/${lot.code}/csv`} download>
              {t("csv")}
            </a>
          )
        }
        note={
          lot.total > 0 && (
            <span className="flex flex-wrap gap-x-5 gap-y-1">
              {(Object.entries(lot.byStatus) as [UnitStatus, number][]).map(([status, n]) => (
                <span key={status} className="inline-flex items-center gap-2">
                  <UnitStatusTag status={status} />
                  <strong className="text-ink">{format.number(n)}</strong>
                </span>
              ))}
            </span>
          )
        }
      >
        {units.length > 0 && (
          <table className="data">
            <thead>
              <tr>
                <th>{common("serial")}</th>
                <th>{common("status")}</th>
                <th>{common("order")}</th>
                <th>{common("product")}</th>
                <th>{t("station")}</th>
                <th>{t("at")}</th>
              </tr>
            </thead>
            <tbody>
              {units.map((unit) => (
                <tr key={`${unit.serial}-${unit.station}`}>
                  <td>
                    <Link href={`${base}/units/${unit.serial}`} className="row-link no-underline">
                      <Code>{unit.serial}</Code>
                    </Link>
                  </td>
                  <td>
                    <UnitStatusTag status={unit.status} />
                  </td>
                  <td>
                    <Code>{unit.orderCode}</Code>
                  </td>
                  <td>
                    <Code>{unit.itemCode}</Code>
                  </td>
                  <td>
                    <Code>{unit.station}</Code>
                  </td>
                  <td className="whitespace-nowrap">
                    <When at={unit.at} zone={zone} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <Pages page={page} size={PAGE} total={lot.total} href={(p) => `${base}/lots/${lot.code}?page=${p}`} />
      </Panel>
    </>
  );
}
