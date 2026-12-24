import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { ReturnToLine, ScrapUnit } from "@/office/quality-forms";
import { UnitFinder } from "@/office/unit-finder";
import { listRepairs } from "@/server/services/listings";
import { openPage } from "@/server/web";
import { Code, Empty, PageHead, Panel } from "@/ui/layout";
import { RouteRail } from "@/ui/route-rail";
import { Notice, Status } from "@/ui/status";
import { timeText } from "@/ui/when";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("repair"))("title") };
}

export default async function RepairPage({ params }: PageProps<"/w/[slug]/repair">) {
  const { slug, base, zone, can, read } = await openPage(params);
  const t = await getTranslations("repair");
  const units = await read(listRepairs);
  const decide = can("quality.decide");
  return (
    <>
      <PageHead title={t("title")} note={t("note")}>
        {units.length > 1 && <UnitFinder serials={units.map((u) => u.serial)} />}
      </PageHead>
      {!decide && units.length > 0 && <Notice tone="info">{t("no_permission")}</Notice>}
      {!units.length && (
        <Panel>
          <Empty title={t("empty")}>{t("empty_note")}</Empty>
        </Panel>
      )}
      {units.map((unit) => {
        const limitReached = unit.reworkCount >= unit.reworkLimit;
        return (
          <Panel
            key={unit.serial}
            id={unit.serial}
            className="scroll-mt-6 target:border-ink"
            title={
              <Link href={`${base}/units/${unit.serial}`}>
                <Code className="text-xl">{unit.serial}</Code>
              </Link>
            }
            note={`${unit.itemCode} – ${unit.itemName}`}
            actions={decide && <ScrapUnit slug={slug} serial={unit.serial} />}
          >
            <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[1.4fr_1fr]">
              <div className="flex min-w-0 flex-col gap-4">
                <div>
                  <Status tone="stop">
                    {unit.defectCode} – {unit.defectName}
                  </Status>
                  <FoundAt unit={unit} zone={zone} />
                  {unit.note && <p className="mt-1">“{unit.note}”</p>}
                </div>
                <div className="overflow-x-auto pb-1">
                  <RouteRail
                    label={unit.serial}
                    steps={unit.steps.map((step) => ({
                      ...step,
                      state:
                        step.seq < unit.failedSeq ? "done" : step.seq === unit.failedSeq ? "failed" : "ahead",
                    }))}
                  />
                </div>
                <p className="text-sm text-ink-2">
                  {t("repaired", { n: unit.reworkCount, limit: unit.reworkLimit })}
                </p>
              </div>
              {decide &&
                (limitReached ? (
                  <Notice tone="wait">{t("limit_reached")}</Notice>
                ) : (
                  <ReturnToLine slug={slug} unit={unit} />
                ))}
            </div>
          </Panel>
        );
      })}
    </>
  );
}

async function FoundAt({
  unit,
  zone,
}: {
  unit: { station: string | null; member: string | null; foundAt: string };
  zone: string;
}) {
  const t = await getTranslations("repair");
  const when = timeText(await getFormatter(), zone, unit.foundAt);
  return (
    <p className="mt-1 text-sm text-ink-2">
      {unit.station ? t("found", { station: unit.station, when }) : t("found_office", { when })}
      {unit.member && ` ${t("by", { name: unit.member })}`}
    </p>
  );
}
