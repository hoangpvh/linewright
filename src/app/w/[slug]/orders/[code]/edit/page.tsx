import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { OrderForm } from "@/office/order-form";
import { listItems, listLines, orderHead } from "@/server/services/listings";
import { openPage } from "@/server/web";
import { PageHead, Panel } from "@/ui/layout";

export default async function EditOrderPage({ params }: PageProps<"/w/[slug]/orders/[code]/edit">) {
  const { slug, base, can, read } = await openPage(params);
  const { code } = await params;
  if (!can("orders.manage")) notFound();
  const { order, products, lines } = await read(async (tx) => ({
    order: await orderHead(tx, code),
    products: await listItems(tx, "product"),
    lines: await listLines(tx),
  }));
  if (!order) notFound();
  if (order.status !== "draft") redirect(`${base}/orders/${code}`);
  const t = await getTranslations("orders");
  return (
    <>
      <PageHead title={t("edit_title", { code })} />
      <Panel>
        <OrderForm slug={slug} code={code} products={products} lines={lines} initial={order} />
      </Panel>
    </>
  );
}
