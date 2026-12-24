import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { explode } from "@/domain/bom";
import { BomEditor, BomTable } from "@/office/bom-editor";
import { Filters } from "@/office/filters";
import { ArchiveItem, ItemDialog } from "@/office/item-form";
import { LotTable } from "@/office/lot-table";
import { NeedTable, RoutePreview } from "@/office/order-draft";
import { RouteEditor } from "@/office/route-editor";
import { bomLines, itemByCode, listItems, listLines, listLots, usedIn } from "@/server/services/listings";
import { loadBomGraph, loadRoute } from "@/server/services/orders";
import { first, openPage } from "@/server/web";
import { Button, LinkButton } from "@/ui/button";
import { Code, Facts, PageHead, Panel } from "@/ui/layout";
import { Status } from "@/ui/status";

export async function generateMetadata({ params }: PageProps<"/w/[slug]/items/[code]">): Promise<Metadata> {
  return { title: decodeURIComponent((await params).code) };
}

const DEFAULT_QTY = 100;

export default async function ItemPage({ params, searchParams }: PageProps<"/w/[slug]/items/[code]">) {
  const { slug, base, zone, can, read } = await openPage(params);
  const code = decodeURIComponent((await params).code);
  const query = await searchParams;
  const qty = Math.min(1_000_000, Math.max(1, Math.trunc(Number(first(query.qty))) || DEFAULT_QTY));
  const data = await read(async (tx) => {
    const item = await itemByCode(tx, code);
    if (!item) return null;
    const lines = await listLines(tx);
    const line =
      lines.find((l) => l.code === first(query.line)) ??
      lines.find((l) => item.routeLines.includes(l.code)) ??
      lines[0];
    const all = await listItems(tx);
    const graph = await loadBomGraph(tx);
    return {
      item,
      all,
      lines,
      line,
      bom: item.kind === "material" ? [] : await bomLines(tx, item.id),
      route: item.kind === "product" && line ? await loadRoute(tx, item.id, line.id) : null,
      need: item.kind === "material" ? null : explode(item.id, qty, graph.items, graph.edges),
      parents: item.kind === "product" ? [] : await usedIn(tx, item.id),
      lots: item.kind === "material" ? await listLots(tx, item.id) : [],
    };
  });
  if (!data) notFound();
  const { item, all, line, lines, bom, route, need, parents, lots } = data;
  const t = await getTranslations("items");
  const orders = await getTranslations("orders");
  const manage = can("master.manage") && !item.archived;
  const byId = new Map(all.map((i) => [i.id, i]));
  const needs = (need?.ok ? need.requirements : []).map((r) => {
    const { code = "", name = "", unit = "" } = byId.get(r.itemId) ?? {};
    return { ...r, code, name, unit };
  });
  const ready = item.kind === "product" && item.bomVersion && item.routeLines.length > 0;
  const path = `${base}/items/${item.code}`;

  return (
    <>
      <PageHead
        title={
          <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Code>{item.code}</Code>
            {item.archived && <Status tone="idle">{t("archived")}</Status>}
          </span>
        }
        note={item.name}
      >
        {manage && (
          <>
            <ArchiveItem slug={slug} item={item} />
            <ItemDialog slug={slug} item={item} />
          </>
        )}
        {ready && can("orders.manage") && !item.archived && (
          <LinkButton href={`${base}/orders/new?product=${item.code}`}>{orders("new")}</LinkButton>
        )}
      </PageHead>
      <Panel>
        <Facts
          items={[
            [t("kind"), t(`kinds.${item.kind}`)],
            [(await getTranslations("common"))("unit"), item.unit],
            ...(item.kind === "material" ? [[t("rounding"), item.roundingStep] as [string, string]] : []),
            ...(item.kind === "product" ? [[t("rework_limit"), item.reworkLimit] as [string, number]] : []),
          ]}
        />
      </Panel>

      {item.kind !== "material" && (
        <Panel
          title={t("bom.title")}
          note={
            manage
              ? t("bom.note", { code: item.code })
              : item.bomVersion
                ? t("version", { n: item.bomVersion })
                : t("missing")
          }
          flush
        >
          {manage ? (
            <BomEditor
              slug={slug}
              itemId={item.id}
              version={item.bomVersion ?? 0}
              saved={bom}
              choices={all.filter((i) => i.kind !== "product" && i.id !== item.id)}
            />
          ) : (
            <BomTable lines={bom} />
          )}
        </Panel>
      )}

      {needs.length > 0 && (
        <Panel
          title={t("need.title", { qty })}
          note={t("need.note")}
          flush
          actions={
            <form className="flex items-end gap-2" action={path}>
              {line && <input type="hidden" name="line" value={line.code} />}
              <label className="flex flex-col text-sm font-semibold">
                {t("need.qty")}
                <input
                  name="qty"
                  type="number"
                  min={1}
                  max={1_000_000}
                  defaultValue={qty}
                  className="control mt-1 w-28!"
                />
              </label>
              <Button type="submit" look="line">
                {t("need.show")}
              </Button>
            </form>
          }
        >
          <NeedTable needs={needs} qty={qty} />
        </Panel>
      )}

      {item.kind === "product" && manage && (
        <Panel title={t("route.title")} note={t("route.note")}>
          {lines.length > 1 && (
            <div className="mb-5">
              <Filters
                label={t("route.line")}
                options={lines.map((l) => ({
                  href: `${path}?line=${l.code}`,
                  text: `${l.code} – ${l.name}`,
                  active: l.id === line?.id,
                }))}
              />
            </div>
          )}
          {!line && (
            <div className="flex flex-wrap items-center gap-4">
              <p className="text-ink-2">{t("route.no_lines")}</p>
              <LinkButton look="line" size="sm" href={`${base}/floor`}>
                {(await getTranslations("office.nav"))("floor")}
              </LinkButton>
            </div>
          )}
          {line && !line.stations.length && <p className="text-ink-2">{t("route.no_stations")}</p>}
          {line && line.stations.length > 0 && (
            <RouteEditor
              key={line.id}
              slug={slug}
              itemId={item.id}
              lineId={line.id}
              version={route?.version ?? 0}
              saved={route?.steps ?? []}
              stations={line.stations}
              materials={needs.map((n) => ({ id: n.itemId, code: n.code, name: n.name }))}
            />
          )}
        </Panel>
      )}
      {item.kind === "product" && !manage && route && <RoutePreview steps={route.steps} />}

      {item.kind !== "product" && (
        <Panel title={t("used_in")}>
          {parents.length ? (
            <ul className="flex flex-col gap-2">
              {parents.map((parent) => (
                <li key={parent.code}>
                  <Link href={`${base}/items/${parent.code}`} className="font-semibold">
                    <Code>{parent.code}</Code>
                  </Link>
                  <span className="ml-3 text-ink-2">{parent.name}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">{t("not_used")}</p>
          )}
        </Panel>
      )}
      {lots.length > 0 && (
        <Panel title={t("lots")} flush>
          <LotTable lots={lots} base={base} zone={zone} />
        </Panel>
      )}
    </>
  );
}
