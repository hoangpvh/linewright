import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { LotRow } from "@/server/services/listings";
import { Code } from "@/ui/layout";
import { Status } from "@/ui/status";
import { When } from "@/ui/when";

export function LotTable({ lots, base, zone }: { lots: LotRow[]; base: string; zone: string }) {
  const t = useTranslations("lots");
  const common = useTranslations("common");
  const format = useFormatter();
  const amount = (value: string) => format.number(Number(value), { maximumFractionDigits: 2 });
  return (
    <table className="data">
      <thead>
        <tr>
          <th>{common("lot")}</th>
          <th>{common("material")}</th>
          <th>{t("supplier")}</th>
          <th className="num">{t("used")}</th>
          <th className="num">{t("received")}</th>
          <th>{t("received_at")}</th>
          <th>{common("status")}</th>
        </tr>
      </thead>
      <tbody>
        {lots.map((lot) => (
          <tr key={lot.code}>
            <td>
              <Link href={`${base}/lots/${lot.code}`} className="row-link no-underline">
                <Code className="font-bold">{lot.code}</Code>
              </Link>
            </td>
            <td>
              <Code>{lot.itemCode}</Code>
              <p className="text-sm text-ink-2">{lot.itemName}</p>
            </td>
            <td>{lot.supplier || "–"}</td>
            <td className="num">{amount(lot.used)}</td>
            <td className="num whitespace-nowrap">
              {amount(lot.qtyReceived)} {lot.unit}
            </td>
            <td className="whitespace-nowrap">
              <When at={lot.receivedAt} zone={zone} style="day" />
            </td>
            <td>
              <Status tone={lot.blocked ? "stop" : "pass"}>{lot.blocked ? t("blocked") : t("ok")}</Status>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
