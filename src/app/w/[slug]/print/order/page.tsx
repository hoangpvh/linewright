import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { labelText } from "@/domain/codes";
import { CodeSymbol } from "@/print/symbol";
import { PrintHead } from "@/print/toolbar";
import { orderHead, releasedOrder } from "@/server/services/listings";
import { first, openPage } from "@/server/web";
import { Code } from "@/ui/layout";
import { Day } from "@/ui/when";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("print"))("order_card") };
}

/** The sheet that travels with the material of an order and starts it at a station. */
export default async function OrderCardPage({ params, searchParams }: PageProps<"/w/[slug]/print/order">) {
  const { base, read } = await openPage(params);
  const code = first((await searchParams).order) ?? "";
  const found = await read(async (tx) => {
    const order = await orderHead(tx, code);
    return order && order.status !== "draft" ? { order, ...(await releasedOrder(tx, order.id)) } : null;
  });
  if (!found) notFound();
  const { order, steps, materials } = found;
  const t = await getTranslations("print");
  const orders = await getTranslations("orders");
  const common = await getTranslations("common");
  const format = await getFormatter();
  const cell = "border border-black px-[2mm] py-[1mm] text-left";
  return (
    <>
      <PrintHead title={t("order_card")} note={t("order_card_note")} back={`${base}/orders/${order.code}`} />
      <div className="overflow-x-auto print:overflow-visible">
        <article className="w-[180mm] border border-rule-2 bg-white p-[8mm] text-black print:border-0 print:p-0">
          <header className="flex items-start justify-between gap-[6mm] border-b-2 border-black pb-[5mm]">
            <div>
              <p className="font-code text-[24pt] font-bold tracking-tight">{order.code}</p>
              <p className="mt-[1mm] text-[13pt] font-semibold">
                {order.itemCode} – {order.itemName}
              </p>
              <p className="mt-[3mm] text-[11pt]">
                {orders("facts.qty")}: <strong>{format.number(order.qty)}</strong>
                <br />
                {orders("facts.line")}: <strong>{`${order.lineCode} – ${order.lineName}`}</strong>
                <br />
                {orders("facts.due")}:{" "}
                <strong>
                  <Day day={order.dueDate} />
                </strong>
              </p>
            </div>
            <CodeSymbol kind="qr" text={labelText.order(order.code)} className="size-[42mm] shrink-0" />
          </header>
          <h2 className="mt-[5mm] mb-[2mm] text-[13pt]">{orders("route")}</h2>
          <table className="w-full border-collapse text-[10pt]">
            <tbody>
              {steps.map((step, i) => (
                <tr key={step.seq}>
                  <td className={`${cell} w-[10mm]`}>{i + 1}</td>
                  <td className={cell}>{step.name}</td>
                  <td className={cell}>{common(`step_kind.${step.kind}`)}</td>
                  <td className={cell}>
                    <Code>{step.stations.join(", ")}</Code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 className="mt-[5mm] mb-[2mm] text-[13pt]">{orders("materials")}</h2>
          <table className="w-full border-collapse text-[10pt]">
            <tbody>
              {materials.map((m) => (
                <tr key={m.itemCode}>
                  <td className={cell}>
                    <Code>{m.itemCode}</Code>
                  </td>
                  <td className={cell}>{m.itemName}</td>
                  <td className={`${cell} text-right!`}>
                    {format.number(Number(m.qtyRequired), { maximumFractionDigits: 4 })} {m.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </div>
    </>
  );
}
