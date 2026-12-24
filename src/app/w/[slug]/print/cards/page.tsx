import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { labelText } from "@/domain/codes";
import { Card } from "@/print/sheet";
import { PrintHead } from "@/print/toolbar";
import { listDefectCodes } from "@/server/services/master";
import { openPage } from "@/server/web";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("print"))("cards_title") };
}

export default async function CardsPage({ params }: PageProps<"/w/[slug]/print/cards">) {
  const { base, read } = await openPage(params);
  const t = await getTranslations("print");
  const defects = await read(listDefectCodes);
  return (
    <>
      <PrintHead title={t("cards_title")} note={t("cards_note")} back={`${base}/floor`} />
      <div className="flex flex-wrap gap-[4mm]">
        <Card text={labelText.pass} title={t("pass")} note={t("instructions")} />
        {defects.map((defect) => (
          <Card key={defect.id} text={labelText.defect(defect.code)} title={defect.name} note={defect.code} />
        ))}
      </div>
    </>
  );
}
