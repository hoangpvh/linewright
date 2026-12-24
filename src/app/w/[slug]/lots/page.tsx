import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Filters } from "@/office/filters";
import { RegisterLot } from "@/office/lot-forms";
import { LotTable } from "@/office/lot-table";
import { listItems, listLots } from "@/server/services/listings";
import { first, openPage } from "@/server/web";
import { LinkButton } from "@/ui/button";
import { Empty, PageHead, Panel } from "@/ui/layout";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("lots"))("title") };
}

export default async function LotsPage({ params, searchParams }: PageProps<"/w/[slug]/lots">) {
  const { slug, base, zone, can, read } = await openPage(params);
  const onlyBlocked = first((await searchParams).show) === "blocked";
  const t = await getTranslations("lots");
  const { lots, materials } = await read(async (tx) => ({
    lots: await listLots(tx),
    materials: await listItems(tx, "material"),
  }));
  const shown = onlyBlocked ? lots.filter((lot) => lot.blocked) : lots;
  const register =
    can("lots.manage") &&
    (materials.length ? (
      <RegisterLot slug={slug} materials={materials} />
    ) : (
      can("master.manage") && (
        <LinkButton href={`${base}/items?kind=material`}>{t("need_material")}</LinkButton>
      )
    ));
  return (
    <>
      <PageHead title={t("title")} note={t("note")}>
        {lots.length > 0 && register}
      </PageHead>
      {lots.length ? (
        <div>
          <Filters
            label={t("filter.label")}
            options={[
              { href: `${base}/lots`, text: t("filter.all"), active: !onlyBlocked },
              { href: `${base}/lots?show=blocked`, text: t("filter.blocked"), active: onlyBlocked },
            ]}
          />
          <Panel flush className="rounded-t-none border-t-0">
            {shown.length ? (
              <LotTable lots={shown} base={base} zone={zone} />
            ) : (
              <Empty title={t("none_blocked")} />
            )}
          </Panel>
        </div>
      ) : (
        <Panel>
          <Empty title={t("empty")} action={register}>
            {t("note")}
          </Empty>
        </Panel>
      )}
    </>
  );
}
