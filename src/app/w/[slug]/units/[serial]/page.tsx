import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { SendToRepair } from "@/office/quality-forms";
import { UnitStatusTag } from "@/office/status-tags";
import { listDefectCodes } from "@/server/services/master";
import { type TraceEvent, traceUnit, type UnitTrace } from "@/server/services/trace";
import { openPage } from "@/server/web";
import { LinkButton } from "@/ui/button";
import { Code, Facts, PageHead, Panel } from "@/ui/layout";
import { type RailState, RouteRail } from "@/ui/route-rail";
import { explainReason } from "@/ui/scan-reason";
import { Mark, Status, type Tone } from "@/ui/status";
import { When } from "@/ui/when";

const EVENT_TONES: Record<TraceEvent["kind"], Tone> = {
  pass: "pass",
  fail: "stop",
  rework: "info",
  scrap: "stop",
  void: "idle",
  refused: "idle",
  held: "wait",
};
const TEXT_TONES: Record<Tone, string> = {
  pass: "text-pass",
  stop: "text-stop",
  wait: "text-wait",
  info: "text-info",
  idle: "text-ink-3",
};

export async function generateMetadata({ params }: PageProps<"/w/[slug]/units/[serial]">): Promise<Metadata> {
  return { title: decodeURIComponent((await params).serial) };
}

function railState(unit: UnitTrace, seq: number): RailState {
  if (unit.status === "completed") return "done";
  const lastFail = unit.events.findLast((e) => e.kind === "fail")?.stepSeq ?? null;
  const reached = unit.nextSeq ?? lastFail ?? unit.events.findLast((e) => e.stepSeq !== null)?.stepSeq ?? 0;
  if (seq < reached) return "done";
  if (seq > reached) return "ahead";
  return unit.status === "in_repair" || unit.status === "scrapped" ? "failed" : "here";
}

export default async function UnitPage({ params }: PageProps<"/w/[slug]/units/[serial]">) {
  const { slug, base, zone, can, read } = await openPage(params);
  const serial = decodeURIComponent((await params).serial).toUpperCase();
  const { unit, defects } = await read(async (tx) => ({
    unit: await traceUnit(tx, serial),
    defects: await listDefectCodes(tx),
  }));
  if (!unit) notFound();
  const t = await getTranslations("trace.unit");
  const common = await getTranslations("common");
  const format = await getFormatter();
  const mayReport =
    can("quality.decide") &&
    defects.length > 0 &&
    unit.orderStatus !== "closed" &&
    (unit.status === "in_process" || unit.status === "completed");
  const passedAt = (seq: number) => unit.events.findLast((e) => e.kind === "pass" && e.stepSeq === seq)?.at;
  return (
    <>
      <PageHead
        title={
          <span className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Code className="tracking-tight">{unit.serial}</Code>
            <UnitStatusTag status={unit.status} />
          </span>
        }
        note={`${unit.itemCode} – ${unit.itemName}`}
      >
        {mayReport && <SendToRepair slug={slug} serial={unit.serial} defects={defects} />}
        {unit.status === "in_repair" && (
          <LinkButton href={`${base}/repair#${unit.serial}`}>{common("unit_status.in_repair")}</LinkButton>
        )}
      </PageHead>
      <Panel>
        <div className="flex flex-col gap-7">
          <div className="overflow-x-auto pb-1">
            <RouteRail
              label={unit.serial}
              steps={unit.route.map((step) => {
                const at = passedAt(step.seq);
                const state = railState(unit, step.seq);
                return {
                  ...step,
                  state,
                  below:
                    state === "done" && at ? (
                      <When at={at} zone={zone} />
                    ) : (
                      <Code>{step.stations.join(", ")}</Code>
                    ),
                };
              })}
            />
          </div>
          <Facts
            items={[
              [
                common("order"),
                <Link key="order" href={`${base}/orders/${unit.orderCode}`}>
                  <Code>{unit.orderCode}</Code>
                </Link>,
              ],
              [common("line"), <Code key="line">{unit.lineCode}</Code>],
              [
                t("started"),
                unit.startedAt ? <When key="start" at={unit.startedAt} zone={zone} style="full" /> : "–",
              ],
              [
                t("finished"),
                unit.finishedAt ? <When key="end" at={unit.finishedAt} zone={zone} style="full" /> : "–",
              ],
              [t("reworked"), t("times", { n: unit.reworkCount, limit: unit.reworkLimit })],
              [t("versions"), t("versions_value", { bom: unit.bomVersion, routing: unit.routingVersion })],
            ]}
          />
        </div>
      </Panel>
      <div className="grid items-start gap-6 xl:grid-cols-[1.2fr_1fr]">
        <Panel title={t("history")} flush>
          {unit.events.length ? (
            <ol>
              {unit.events.map((event) => {
                const tone = EVENT_TONES[event.kind];
                return (
                  <li key={event.id} className="flex gap-4 border-t border-rule px-5 py-3">
                    <span className="w-32 shrink-0 text-sm text-ink-2 tabular-nums">
                      <When at={event.at} zone={zone} style="seconds" />
                    </span>
                    <Mark tone={tone} className={`mt-1.5 ${TEXT_TONES[tone]}`} />
                    <div className="min-w-0 flex-1">
                      <EventText event={event} />
                      {event.note && <p className="text-ink-2">“{event.note}”</p>}
                      <p className="flex flex-wrap gap-x-3 text-sm text-ink-3">
                        {event.station && <Code>{event.station}</Code>}
                        {event.member && <span>{event.member}</span>}
                        {event.attempt !== null && event.attempt > 1 && (
                          <span>{t("attempt", { n: event.attempt })}</span>
                        )}
                        {event.late && <span title={t("late_hint")}>{t("late")}</span>}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="border-t border-rule px-5 py-6 text-ink-2">{t("no_history")}</p>
          )}
        </Panel>
        <Panel title={t("materials")} flush>
          {unit.materials.length ? (
            <table className="data">
              <thead>
                <tr>
                  <th>{common("lot")}</th>
                  <th>{common("material")}</th>
                  <th className="num">{common("quantity")}</th>
                  <th>{common("step")}</th>
                </tr>
              </thead>
              <tbody>
                {unit.materials.map((m) => (
                  <tr key={`${m.lotCode}-${m.stepName}-${m.at}`}>
                    <td>
                      <Link href={`${base}/lots/${m.lotCode}`}>
                        <Code>{m.lotCode}</Code>
                      </Link>
                      {m.blocked && (
                        <div>
                          <Status tone="stop">{common("lot_blocked")}</Status>
                        </div>
                      )}
                    </td>
                    <td>
                      <Code>{m.itemCode}</Code>
                      <p className="text-sm text-ink-2">{m.itemName}</p>
                    </td>
                    <td className="num whitespace-nowrap">
                      {format.number(Number(m.qty), { maximumFractionDigits: 4 })} {m.unit}
                    </td>
                    <td className="text-ink-2">{m.stepName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="border-t border-rule px-5 py-6 text-ink-2">{t("no_materials")}</p>
          )}
        </Panel>
      </div>
    </>
  );
}

async function EventText({ event }: { event: TraceEvent }) {
  const t = await getTranslations("trace.events");
  const scan = await getTranslations("scan.reasons");
  const step = event.stepName ?? "–";
  const reason = event.reason ? explainReason(scan, event.reason, event.detail).title : "";
  const text = {
    pass: () => t("pass", { step }),
    fail: () => t("fail", { step, defect: event.defectName ?? event.defectCode ?? "–" }),
    rework: () => t("rework", { step }),
    scrap: () => t("scrap"),
    void: () => t("void"),
    refused: () => t("refused", { reason }),
    held: () => t("held", { reason }),
  }[event.kind]();
  return <p className="font-semibold">{text}</p>;
}
