import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Filters } from "@/office/filters";
import { ItemDialog } from "@/office/item-form";
import { type ItemKind, itemKinds } from "@/server/db/schema";
import { listItems } from "@/server/services/listings";
import { first, openPage } from "@/server/web";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";
import { Status } from "@/ui/status";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("items"))("title") };
}

export default async function ItemsPage({ params, searchParams }: PageProps<"/w/[slug]/items">) {
  const { slug, base, can, read } = await openPage(params);
  const asked = first((await searchParams).kind) as ItemKind;
  const kind = itemKinds.includes(asked) ? asked : "product";
  const t = await getTranslations("items");
  const common = await getTranslations("common");
  const items = await read((tx) => listItems(tx, kind));
  const create = can("master.manage") && <ItemDialog key={kind} slug={slug} kind={kind} />;
  return (
    <>
      <PageHead title={t("title")}>{items.length > 0 && create}</PageHead>
      <div>
        <Filters
          label={t("kind")}
          options={itemKinds.map((k) => ({
            href: `${base}/items?kind=${k}`,
            text: t(`tabs.${k}`),
            active: k === kind,
          }))}
        />
        <Panel flush className="rounded-t-none border-t-0">
          {items.length ? (
            <table className="data">
              <thead>
                <tr>
                  <th>{common("code")}</th>
                  <th>{common("name")}</th>
                  <th>{common("unit")}</th>
                  {kind !== "material" && <th>{t("bom_version")}</th>}
                  {kind === "product" && <th>{t("route_lines")}</th>}
                  {kind === "material" && <th className="num">{t("rounding")}</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <Link href={`${base}/items/${item.code}`} className="row-link no-underline">
                        <Code className="font-bold">{item.code}</Code>
                      </Link>
                    </td>
                    <td>{item.name}</td>
                    <td>{item.unit}</td>
                    {kind !== "material" && (
                      <td>
                        {item.bomVersion ? (
                          t("version", { n: item.bomVersion })
                        ) : (
                          <Status tone="wait">{t("missing")}</Status>
                        )}
                      </td>
                    )}
                    {kind === "product" && (
                      <td>
                        {item.routeLines.length ? (
                          <Code>{item.routeLines.join(", ")}</Code>
                        ) : (
                          <Status tone="wait">{t("missing")}</Status>
                        )}
                      </td>
                    )}
                    {kind === "material" && <td className="num">{item.roundingStep}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title={t(`empty.${kind}`)} action={create}>
              {t(`empty_note.${kind}`)}
            </Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
