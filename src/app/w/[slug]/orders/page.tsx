import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { localDate } from "@/domain/shift";
import { Filters } from "@/office/filters";
import { OrderProgress, OrderStatusTag } from "@/office/status-tags";
import {
  listItems,
  listLines,
  listOrders,
  ORDER_FILTERS,
  type OrderFilter,
} from "@/server/services/listings";
import { first, openPage } from "@/server/web";
import { LinkButton } from "@/ui/button";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";
import { Status } from "@/ui/status";
import { Day } from "@/ui/when";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("orders"))("title") };
}

export default async function OrdersPage({ params, searchParams }: PageProps<"/w/[slug]/orders">) {
  const { base, zone, can, read } = await openPage(params);
  const asked = first((await searchParams).show);
  const filter: OrderFilter = asked && asked in ORDER_FILTERS ? (asked as OrderFilter) : "open";
  const t = await getTranslations("orders");
  const common = await getTranslations("common");
  const { orders, ready } = await read(async (tx) => ({
    orders: await listOrders(tx, filter),
    ready: (await listItems(tx, "product")).length > 0 && (await listLines(tx)).length > 0,
  }));
  const today = localDate(new Date(), zone);
  const create = can("orders.manage") && ready && (
    <LinkButton href={`${base}/orders/new`}>{t("new")}</LinkButton>
  );
  return (
    <>
      <PageHead title={t("title")}>{create}</PageHead>
      {ready || orders.length || filter !== "open" ? (
        <div>
          <Filters
            label={t("filter.label")}
            options={(Object.keys(ORDER_FILTERS) as OrderFilter[]).map((key) => ({
              href: `${base}/orders?show=${key}`,
              text: t(`filter.${key}`),
              active: key === filter,
            }))}
          />
          <Panel flush className="rounded-t-none border-t-0">
            {orders.length ? (
              <table className="data">
                <thead>
                  <tr>
                    <th>{common("order")}</th>
                    <th>{common("product")}</th>
                    <th>{common("line")}</th>
                    <th>{t("progress")}</th>
                    <th>{t("due")}</th>
                    <th>{common("status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((order) => {
                    const open = order.status === "draft" || order.status === "released";
                    return (
                      <tr key={order.id}>
                        <td>
                          <Link href={`${base}/orders/${order.code}`} className="row-link no-underline">
                            <Code className="font-bold">{order.code}</Code>
                          </Link>
                        </td>
                        <td>
                          <Code>{order.itemCode}</Code>
                          <p className="text-sm text-ink-2">{order.itemName}</p>
                        </td>
                        <td>
                          <Code>{order.lineCode}</Code>
                        </td>
                        <td>
                          <OrderProgress {...order} />
                        </td>
                        <td className="whitespace-nowrap">
                          <Day day={order.dueDate} />
                          {open && order.dueDate < today && (
                            <div>
                              <Status tone="wait">{t("late")}</Status>
                            </div>
                          )}
                        </td>
                        <td>
                          <OrderStatusTag status={order.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <Empty title={t("empty")} action={create}>
                {t("empty_note")}
              </Empty>
            )}
          </Panel>
        </div>
      ) : (
        <Panel>
          <Empty title={t("needs_setup")} action={<LinkButton href={base}>{common("back")}</LinkButton>}>
            {t("needs_setup_note")}
          </Empty>
        </Panel>
      )}
    </>
  );
}
