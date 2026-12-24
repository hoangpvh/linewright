import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { labelText } from "@/domain/codes";
import { LabelOptions, NumberOption } from "@/print/options";
import { labelLook, numberParam } from "@/print/params";
import { LabelSheets } from "@/print/sheet";
import { PrintHead } from "@/print/toolbar";
import { traceLot } from "@/server/services/trace";
import { first, openPage } from "@/server/web";
import { Code } from "@/ui/layout";

const MAX_COPIES = 96;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("lots"))("print") };
}

export default async function LotLabelPage({ params, searchParams }: PageProps<"/w/[slug]/print/lot">) {
  const { base, read } = await openPage(params);
  const query = await searchParams;
  const lot = await read((tx) => traceLot(tx, first(query.code) ?? ""));
  if (!lot) notFound();
  const look = labelLook(query);
  const copies = numberParam(query.copies, 1, MAX_COPIES);
  const t = await getTranslations("print");
  const format = await getFormatter();
  const label = {
    code: lot.code,
    text: labelText.lot(lot.code),
    line1: `${lot.itemCode} · ${lot.itemName}`,
    line2: `${format.number(Number(lot.qtyReceived))} ${lot.unit}`,
  };
  return (
    <>
      <PrintHead
        title={t.rich("lot_title", { code: () => <Code>{lot.code}</Code> })}
        back={`${base}/lots/${lot.code}`}
      />
      <LabelOptions action={`${base}/print/lot`} hidden={{ code: lot.code }} {...look}>
        <NumberOption name="copies" label={t("copies")} value={copies} max={MAX_COPIES} />
      </LabelOptions>
      <div className="flex flex-col gap-6 overflow-x-auto print:block print:overflow-visible">
        <LabelSheets
          labels={Array.from({ length: copies }, (_, i) => ({ id: String(i), ...label }))}
          {...look}
        />
      </div>
    </>
  );
}
