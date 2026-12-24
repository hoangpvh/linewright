"use client";

import { useFormatter, useTranslations } from "next-intl";
import { cx } from "@/ui/cx";
import { Code } from "@/ui/layout";
import { useScanReason } from "@/ui/scan-reason";
import { Mark, TONE_TEXT, type Tone } from "@/ui/status";
import type { Snapshot } from "./engine";
import { useClock } from "./panel";
import type { StationOrder, StationState } from "./protocol";
import type { LogEntry } from "./store";

function Section({
  title,
  children,
  action,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="border-b border-rule px-5 py-4">
      <div className="mb-1.5 flex items-center justify-between gap-3">
        <h2 className="text-xl">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function OrderSection({ order, onChange }: { order: StationOrder | null; onChange: () => void }) {
  const t = useTranslations("station.order");
  const waiting = order?.route.filter((step) => step.here).reduce((sum, step) => sum + step.waiting, 0) ?? 0;
  return (
    <Section
      title={t("title")}
      action={
        <button type="button" onClick={onChange} className="min-h-11 px-1 font-semibold underline">
          {t("change")}
        </button>
      }
    >
      {order ? (
        <>
          <Code className="text-xl font-bold">{order.code}</Code>
          <p className="text-ink-2">{order.itemName}</p>
          <p className="mt-1.5">{t("progress", { done: order.completed, qty: order.qty })}</p>
          <div aria-hidden="true" className="my-1.5 h-2 bg-rule">
            <div className="h-full bg-pass" style={{ width: `${(100 * order.completed) / order.qty}%` }} />
          </div>
          <p className="font-semibold">{t("waiting", { n: waiting })}</p>
        </>
      ) : (
        <p className="text-ink-2">{t("none")}</p>
      )}
    </Section>
  );
}

export function MaterialSection({ order, state }: { order: StationOrder; state: StationState }) {
  const t = useTranslations("station.material");
  const format = useFormatter();
  if (!order.materials.length) return null;
  return (
    <Section title={t("title")}>
      <ul className="flex flex-col gap-2.5">
        {order.materials.map((material) => {
          const lot = state.loaded.find((l) => l.itemCode === material.itemCode);
          const left = lot ? Number(lot.received) - Number(lot.used) : 0;
          const tone: Tone = !lot ? "wait" : lot.blocked ? "stop" : left <= 0 ? "wait" : "pass";
          return (
            <li key={material.itemCode} className="flex gap-3">
              <Mark tone={tone} size={14} className={cx("mt-1.5", TONE_TEXT[tone])} />
              <div className="min-w-0">
                <p className="leading-tight font-semibold">{material.itemName}</p>
                <p className="text-sm text-ink-2">
                  {lot ? (
                    <>
                      <Code>{lot.lotCode}</Code>
                      {", "}
                      {lot.blocked
                        ? t("blocked")
                        : left > 0
                          ? t("left", { n: format.number(Math.floor(left)), unit: lot.unit })
                          : t("empty")}
                    </>
                  ) : (
                    t("missing")
                  )}
                </p>
              </div>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

function entryTone({ outcome, type }: LogEntry): Tone {
  if (outcome === "queued") return "info";
  if (outcome === "rejected") return "stop";
  return outcome === "held" || type === "fail" ? "wait" : "pass";
}

export function RecentSection({ snapshot, state }: { snapshot: Snapshot; state: StationState }) {
  const t = useTranslations("station.recent");
  const explain = useScanReason();
  const clock = useClock(state.workspace.timezone);
  const text = (entry: LogEntry) => {
    if (entry.outcome === "queued") return t("queued");
    if (entry.outcome === "held") return t("held");
    if (entry.outcome === "rejected") return explain(entry.reason!, entry.detail).title;
    return t(`accepted.${entry.type}`);
  };
  return (
    <Section
      title={t("title")}
      action={<span className="text-sm text-ink-2">{t("done", { n: state.doneThisShift })}</span>}
    >
      {snapshot.recent.length ? (
        <ol className="flex flex-col gap-1.5">
          {snapshot.recent.slice(0, 8).map((entry) => (
            <li key={entry.id} className="flex items-baseline gap-3">
              <Mark tone={entryTone(entry)} className={TONE_TEXT[entryTone(entry)]} />
              <span className="min-w-0 flex-1">
                <Code className="font-bold">{entry.code}</Code>
                <span className="block text-sm leading-tight text-ink-2">{text(entry)}</span>
              </span>
              <span className="text-sm text-ink-3 tabular-nums">{clock(entry.at)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-ink-2">{t("none")}</p>
      )}
    </Section>
  );
}

export function SampleSection({ state, onScan }: { state: StationState; onScan: (serial: string) => void }) {
  const t = useTranslations("station.samples");
  if (!state.workspace.isDemo || !state.currentOrder) return null;
  return (
    <section className="border-b border-wait-fill bg-wait-soft px-5 py-4">
      <h2 className="text-xl">{t("title")}</h2>
      {state.samples.length ? (
        <>
          <p className="mb-2 text-sm text-ink-2">{t("note")}</p>
          <ul className="grid gap-1.5">
            {state.samples.map((sample) => (
              <li key={sample.serial}>
                <button
                  type="button"
                  onClick={() => onScan(sample.serial)}
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded border-2 border-rule-2 bg-white px-3 text-left hover:border-ink"
                >
                  <Code className="font-bold">{sample.serial}</Code>
                  <span className="text-sm text-ink-2">{t(sample.kind)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-sm text-ink-2">{t("empty")}</p>
      )}
    </section>
  );
}
