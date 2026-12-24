import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { localDate } from "@/domain/shift";
import { OrderForm } from "@/office/order-form";
import { listItems, listLines } from "@/server/services/listings";
import { first, openPage } from "@/server/web";
import { PageHead, Panel } from "@/ui/layout";

const DAYS_AHEAD = 7;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("orders"))("new") };
}

export default async function NewOrderPage({ params, searchParams }: PageProps<"/w/[slug]/orders/new">) {
  const { slug, zone, can, read } = await openPage(params);
  if (!can("orders.manage")) notFound();
  const wanted = first((await searchParams).product);
  const t = await getTranslations("orders");
  const { products, lines } = await read(async (tx) => ({
    products: await listItems(tx, "product"),
    lines: await listLines(tx),
  }));
  return (
    <>
      <PageHead title={t("new")} />
      <Panel>
        <OrderForm
          slug={slug}
          code={null}
          products={products}
          lines={lines}
          initial={{
            itemId:
              products.find((p) => p.code === wanted)?.id ?? (products.length === 1 ? products[0]!.id : ""),
            lineId: lines.length === 1 ? lines[0]!.id : "",
            qty: "",
            dueDate: localDate(new Date(Date.now() + DAYS_AHEAD * 86_400_000), zone),
          }}
        />
      </Panel>
    </>
  );
}
