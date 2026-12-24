import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { CloseButton, DeleteDraftButton, ReleaseButton } from "@/office/order-buttons";
import { type NamedRequirement, NeedTable, ReleaseCheck, RoutePreview } from "@/office/order-draft";
import { Pages } from "@/office/pages";
import { OrderProgress, OrderStatusTag, UnitStatusTag } from "@/office/status-tags";
import { UnitFilter } from "@/office/unit-filter";
import { type UnitStatus, unitStatuses } from "@/server/db/schema";
import { listItems, listUnits, type OrderHead, orderHead, releasedOrder } from "@/server/services/listings";
import { planRelease } from "@/server/services/orders";
import { first, openPage } from "@/server/web";
import { LinkButton } from "@/ui/button";
import { Code, Facts, PageHead, Panel } from "@/ui/layout";
import { RouteRail } from "@/ui/route-rail";
import { Notice } from "@/ui/status";
import { Day, When } from "@/ui/when";

const PAGE = 25;

export async function generateMetadata({ params }: PageProps<"/w/[slug]/orders/[code]">): Promise<Metadata> {
  return { title: (await params).code };
}

export default async function OrderPage({ params, searchParams }: PageProps<"/w/[slug]/orders/[code]">) {
  const page = await openPage(params);
  const { code } = await params;
  const order = await page.read((tx) => orderHead(tx, decodeURIComponent(code)));
  if (!order) notFound();
  const query = await searchParams;
  return order.status === "draft" ? (
    <DraftOrder order={order} page={page} />
  ) : (
    <ReleasedOrder
      order={order}
      page={page}
      status={first(query.status)}
      number={Number(first(query.page)) || 0}
    />
  );
}

type Page = Awaited<ReturnType<typeof openPage>>;

async function Head({ order, children }: { order: OrderHead; children: ReactNode }) {
  return (
    <PageHead
      title={
        <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Code className="tracking-tight">{order.code}</Code>
          <OrderStatusTag status={order.status} />
        </span>
      }
      note={`${order.itemCode} – ${order.itemName}`}
    >
      {children}
    </PageHead>
  );
}

async function DraftOrder({ order, page }: { order: OrderHead; page: Page }) {
  const t = await getTranslations("orders");
  const common = await getTranslations("common");
  const format = await getFormatter();
  const { plan, items } = await page.read(async (tx) => ({
    plan: await planRelease(tx, order),
    items: await listItems(tx),
  }));
  const byId = new Map(items.map((i) => [i.id, i]));
  const needs: NamedRequirement[] = plan.requirements.map((r) => ({
    ...r,
    code: byId.get(r.itemId)?.code ?? "",
    name: byId.get(r.itemId)?.name ?? "",
    unit: byId.get(r.itemId)?.unit ?? "",
  }));
  const manage = page.can("orders.manage");
  return (
    <>
      <Head order={order}>
        {manage && (
          <>
            <LinkButton look="line" href={`${page.base}/orders/${order.code}/edit`}>
              {common("edit")}
            </LinkButton>
            <DeleteDraftButton slug={page.slug} code={order.code} />
            {!plan.problems.length && <ReleaseButton slug={page.slug} code={order.code} qty={order.qty} />}
          </>
        )}
      </Head>
      <ReleaseCheck problems={plan.problems} productHref={`${page.base}/items/${order.itemCode}`} />
      <Panel>
        <Facts
          items={[
            [t("facts.qty"), format.number(order.qty)],
            [t("facts.line"), `${order.lineCode} – ${order.lineName}`],
            [t("facts.due"), <Day key="due" day={order.dueDate} />],
            [t("facts.created"), <When key="created" at={order.createdAt} zone={page.zone} style="full" />],
          ]}
        />
      </Panel>
      {plan.route && <RoutePreview steps={plan.route.steps} />}
      {needs.length > 0 && (
        <Panel title={t("materials")} note={t("materials_preview", { qty: order.qty })} flush>
          <NeedTable needs={needs} qty={order.qty} />
        </Panel>
      )}
    </>
  );
}

async function ReleasedOrder({
  order,
  page,
  status,
  number,
}: {
  order: OrderHead;
  page: Page;
  status: string | undefined;
  number: number;
}) {
  const t = await getTranslations("orders");
  const common = await getTranslations("common");
  const format = await getFormatter();
  const wanted = unitStatuses.includes(status as UnitStatus) ? (status as UnitStatus) : null;
  const { steps, materials, counts, units } = await page.read(async (tx) => ({
    ...(await releasedOrder(tx, order.id)),
    units: await listUnits(tx, order.id, { status: wanted, limit: PAGE, offset: Math.max(0, number) * PAGE }),
  }));
  const amount = (value: string) => format.number(Number(value), { maximumFractionDigits: 4 });
  const path = `${page.base}/orders/${order.code}`;
  const isOpen = order.status === "released";
  const untouched = isOpen && (counts.waiting ?? 0) === order.qty;
  return (
    <>
      <Head order={order}>
        {isOpen && page.can("orders.manage") && <CloseButton slug={page.slug} code={order.code} />}
        <LinkButton
          look={untouched ? "solid" : "line"}
          href={`${page.base}/print/labels?order=${order.code}`}
        >
          {t("labels")}
        </LinkButton>
      </Head>
      {untouched && <Notice tone="info">{t("next_steps")}</Notice>}
      <Panel>
        <div className="flex flex-col gap-6">
          <OrderProgress qty={order.qty} completed={counts.completed ?? 0} scrapped={counts.scrapped ?? 0} />
          <Facts
            items={[
              [t("facts.line"), `${order.lineCode} – ${order.lineName}`],
              [t("facts.due"), <Day key="due" day={order.dueDate} />],
              [
                t("facts.released"),
                <When key="released" at={order.releasedAt!} zone={page.zone} style="full" />,
              ],
              ...(order.completedAt
                ? [
                    [
                      t("facts.finished"),
                      <When key="done" at={order.completedAt} zone={page.zone} style="full" />,
                    ] as [string, ReactNode],
                  ]
                : []),
              ...(order.closedAt
                ? [
                    [
                      t("facts.closed"),
                      <When key="closed" at={order.closedAt} zone={page.zone} style="full" />,
                    ] as [string, ReactNode],
                  ]
                : []),
              [t("facts.rework_limit"), order.reworkLimit],
            ]}
          />
        </div>
      </Panel>
      <Panel title={t("route")} note={t("route_frozen", { version: order.routingVersion ?? 0 })}>
        <div className="overflow-x-auto pb-1">
          <RouteRail
            label={t("route")}
            steps={steps.map((s) => ({
              ...s,
              state: s.waiting ? "here" : "ahead",
              above: s.waiting ? t("waiting", { n: s.waiting }) : null,
              below: <Code>{s.stations.join(", ")}</Code>,
            }))}
          />
        </div>
      </Panel>
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel
          title={t("units")}
          flush
          actions={<UnitFilter path={path} status={wanted} counts={counts} total={order.qty} />}
        >
          {units.length ? (
            <table className="data">
              <thead>
                <tr>
                  <th>{common("serial")}</th>
                  <th>{common("status")}</th>
                  <th>{t("now_at")}</th>
                </tr>
              </thead>
              <tbody>
                {units.map((unit) => (
                  <tr key={unit.serial}>
                    <td>
                      <Link href={`${page.base}/units/${unit.serial}`} className="row-link no-underline">
                        <Code>{unit.serial}</Code>
                      </Link>
                    </td>
                    <td>
                      <UnitStatusTag status={unit.status} />
                    </td>
                    <td className="text-ink-2">{unit.stepName ?? "–"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="border-t border-rule px-5 py-6 text-ink-2">{t("no_units")}</p>
          )}
          <Pages
            page={number}
            size={PAGE}
            total={wanted ? (counts[wanted] ?? 0) : order.qty}
            href={(p) =>
              `${path}?${new URLSearchParams({ ...(wanted ? { status: wanted } : {}), page: String(p) })}`
            }
          />
        </Panel>
        <Panel title={t("materials")} note={t("materials_frozen", { version: order.bomVersion ?? 0 })} flush>
          <table className="data">
            <thead>
              <tr>
                <th>{common("material")}</th>
                <th className="num">{t("required")}</th>
                <th className="num">{t("used")}</th>
                <th>{t("traced_at")}</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((m) => (
                <tr key={m.itemCode}>
                  <td>
                    <Code>{m.itemCode}</Code>
                    <p className="text-sm text-ink-2">{m.itemName}</p>
                  </td>
                  <td className="num whitespace-nowrap">
                    {amount(m.qtyRequired)} {m.unit}
                  </td>
                  <td className="num">{m.used === null ? "–" : amount(m.used)}</td>
                  <td className="text-ink-2">{m.stepName ?? t("not_traced")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>
    </>
  );
}
