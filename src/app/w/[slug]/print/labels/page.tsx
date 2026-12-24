import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { labelText, serialNumber } from "@/domain/codes";
import { LabelOptions, NumberOption } from "@/print/options";
import { labelLook, numberParam } from "@/print/params";
import { Card, LabelSheets } from "@/print/sheet";
import { PrintHead } from "@/print/toolbar";
import { orderHead } from "@/server/services/listings";
import { first, openPage } from "@/server/web";
import { Code } from "@/ui/layout";

const MAX_LABELS = 500;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("orders"))("labels") };
}

export default async function LabelsPage({ params, searchParams }: PageProps<"/w/[slug]/print/labels">) {
  const { base, read } = await openPage(params);
  const query = await searchParams;
  const code = first(query.order) ?? "";
  const order = await read((tx) => orderHead(tx, code));
  if (!order || order.status === "draft") notFound();
  const { size, symbol } = labelLook(query);
  const from = numberParam(query.from, 1, order.qty);
  const to = Math.min(numberParam(query.to, order.qty, order.qty), from + MAX_LABELS - 1);
  const labels = Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => {
    const serial = serialNumber(order.code, from + i);
    return {
      id: serial,
      code: order.code,
      number: serial.slice(order.code.length + 1),
      text: serial,
      line1: order.itemCode,
      line2: order.itemName,
    };
  });
  const t = await getTranslations("print");
  return (
    <>
      <PrintHead
        title={t.rich("labels_title", { code: () => <Code>{order.code}</Code> })}
        back={`${base}/orders/${order.code}`}
      />
      <LabelOptions
        action={`${base}/print/labels`}
        hidden={{ order: order.code }}
        size={size}
        symbol={symbol}
      >
        <NumberOption name="from" label={t("from")} value={from} max={order.qty} />
        <NumberOption name="to" label={t("to")} value={to} max={order.qty} />
      </LabelOptions>
      <p className="text-ink-2 print:hidden">
        {t("count", { n: labels.length })}. {t("range_hint")}
      </p>
      <section className="flex flex-wrap items-center gap-6 print:hidden">
        <Card
          text={labelText.order(order.code)}
          title={<Code className="text-[15pt]">{order.code}</Code>}
          note={`${order.itemCode}, ${order.itemName}`}
        />
        <div className="max-w-sm">
          <h2 className="text-2xl">{t("order_card")}</h2>
          <p className="mt-1 text-ink-2">{t("order_card_note")}</p>
          <a
            className="mt-3 inline-block font-semibold underline"
            href={`${base}/print/order?order=${order.code}`}
          >
            {t("order_card_print")}
          </a>
        </div>
      </section>
      <div className="flex flex-col gap-6 overflow-x-auto print:block print:overflow-visible">
        <LabelSheets labels={labels} size={size} symbol={symbol} />
      </div>
    </>
  );
}
