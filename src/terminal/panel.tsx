"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { parseSerial } from "@/domain/codes";
import { cx } from "@/ui/cx";
import { Icon } from "@/ui/icons";
import { RouteRail } from "@/ui/route-rail";
import { useScanReason } from "@/ui/scan-reason";
import { Mark, type Tone } from "@/ui/status";
import { BigButton } from "./big-button";
import type { Snapshot } from "./engine";
import { type Flow, judgesHere, type Missing } from "./flow";
import type { StationOrder, StationState } from "./protocol";
import type { Verdict } from "./verdict";

const GROUNDS: Record<Tone, string> = {
  pass: "bg-pass text-white",
  stop: "bg-stop text-white",
  wait: "bg-wait-fill text-ink",
  info: "bg-info text-white",
  idle: "bg-sheet text-ink",
};

/** The unit number is what people compare with the label in their hand, so it is by far the largest text. */
function BigCode({ code }: { code: string }) {
  const serial = parseSerial(code);
  if (!serial) return <p className="font-code text-4xl font-bold break-all sm:text-5xl">{code}</p>;
  return (
    <p className="font-code font-bold leading-none">
      <span className="block text-2xl opacity-85">{serial.orderCode}</span>
      <span className="block text-[clamp(5rem,15vw,11rem)] tracking-tighter">
        {code.slice(serial.orderCode.length + 1)}
      </span>
    </p>
  );
}

function Face({
  tone,
  title,
  code,
  children,
}: {
  tone: Tone;
  title: ReactNode;
  code?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cx(
        "flex h-full min-h-72 flex-col justify-center gap-5 p-6 motion-safe:animate-[verdict_160ms_ease-out] sm:p-10",
        GROUNDS[tone],
      )}
    >
      <p className="flex items-center gap-4 font-head text-5xl leading-none font-bold sm:text-7xl">
        <Mark tone={tone} size={52} />
        {title}
      </p>
      {code && <BigCode code={code} />}
      {children && <div className="max-w-[36ch] text-2xl leading-snug sm:text-3xl">{children}</div>}
    </div>
  );
}

export function VerdictFace({ verdict, state }: { verdict: Verdict; state: StationState }) {
  const t = useTranslations("station.verdict");
  const explain = useScanReason();
  switch (verdict.kind) {
    case "checking":
      return <Face tone="idle" title={t("checking")} code={verdict.code} />;
    case "stop": {
      const { title, body, extra } = explain(verdict.refusal.reason, verdict.refusal.detail);
      return (
        <Face tone="stop" title={title} code={verdict.code || undefined}>
          <p className="font-semibold">{body}</p>
          {extra && <p className="mt-2 text-xl">{extra}</p>}
        </Face>
      );
    }
    case "saved":
      return (
        <Face tone="info" title={t("saved")} code={verdict.code}>
          {t("saved_body")}
        </Face>
      );
    case "pass":
      return (
        <Face tone="pass" title={t("pass")} code={verdict.code}>
          {verdict.next ? t("next", verdict.next) : t("finished")}
        </Face>
      );
    case "fail":
      return (
        <Face tone="wait" title={t("fail")} code={verdict.code}>
          {t("fail_body", {
            defect: state.defects.find((d) => d.code === verdict.defectCode)?.name ?? verdict.defectCode,
          })}
        </Face>
      );
    case "order":
      return <Face tone="info" title={t("order")} code={verdict.code} />;
    case "lot":
      return (
        <Face tone="info" title={t("lot")}>
          {t("lot_body", verdict)}
        </Face>
      );
  }
}

/** Nothing is happening: says the one thing to do next. */
export function ReadyFace({
  missing,
  order,
  snapshot,
  onOperator,
  onOrder,
}: {
  missing: Missing;
  order: StationOrder | null;
  snapshot: Snapshot;
  onOperator: () => void;
  onOrder: (code: string) => void;
}) {
  const t = useTranslations("station");
  const frame = (icon: ReactNode, title: ReactNode, body: ReactNode) => (
    <div className="flex h-full min-h-72 flex-col bg-sheet">
      <div className="flex flex-1 flex-col justify-center gap-5 p-6 sm:p-10">
        {icon}
        <p className="font-head text-5xl leading-none font-bold sm:text-7xl">{title}</p>
        {body && <div className="max-w-[40ch] text-xl text-ink-2 sm:text-2xl">{body}</div>}
      </div>
      {order && (
        <div className="hidden overflow-x-auto border-t border-rule bg-panel px-10 py-5 sm:block">
          <RouteRail
            label={t("order.route", { code: order.code })}
            steps={order.route.map((step) => ({
              ...step,
              state: step.here ? "here" : "ahead",
              above: step.here ? t("order.here") : undefined,
              below: step.stations.join(", "),
            }))}
          />
        </div>
      )}
    </div>
  );
  if (missing?.what === "operator")
    return frame(
      <Icon name="person" size={72} />,
      t("missing.operator.title"),
      <BigButton onClick={onOperator}>{t("missing.operator.button")}</BigButton>,
    );
  if (missing?.what === "order") {
    const orders = snapshot.state?.orders ?? [];
    return frame(
      <Icon name="scan" size={72} />,
      t("missing.order.title"),
      orders.length ? (
        <>
          <p className="mb-5">{t("missing.order.body")}</p>
          <OrderChoice orders={orders} onOrder={onOrder} />
        </>
      ) : (
        t("missing.order.none")
      ),
    );
  }
  if (missing?.what === "material")
    return frame(
      <Icon name="scan" size={72} />,
      t("missing.material.title", { item: missing.itemCode }),
      t("missing.material.body", { name: missing.itemName }),
    );
  return frame(<Icon name="scan" size={72} />, t("ready.title"), judgesHere(order) ? t("ready.judge") : null);
}

export function OrderChoice({
  orders,
  onOrder,
  current,
}: {
  orders: StationOrder[];
  onOrder: (code: string) => void;
  current?: string | null;
}) {
  const t = useTranslations("station.order");
  return (
    <ul className="flex flex-col gap-2">
      {orders.map((order) => (
        <li key={order.code}>
          <button
            type="button"
            aria-pressed={order.code === current}
            onClick={() => onOrder(order.code)}
            className={cx(
              "flex min-h-16 w-full flex-wrap items-center justify-between gap-x-6 rounded border-2 bg-white px-5 py-2 text-left text-ink",
              order.code === current ? "border-ink" : "border-rule-2 hover:border-ink",
            )}
          >
            <span>
              <strong className="block font-code text-xl">{order.code}</strong>
              <span className="text-base text-ink-2">{order.itemName}</span>
            </span>
            <span className="text-base">{t("progress", { done: order.completed, qty: order.qty })}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function JudgeFace({
  serial,
  state,
  onPass,
  onDefect,
  onCancel,
}: {
  serial: string;
  state: StationState;
  onPass: () => void;
  onDefect: (code: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("station.judging");
  return (
    <div className="flex h-full flex-col gap-5 bg-sheet p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 font-head text-3xl font-bold">{t("title")}</p>
          <BigCode code={serial} />
        </div>
        <BigButton look="line" onClick={onCancel}>
          {t("cancel")}
        </BigButton>
      </div>
      <button
        type="button"
        onClick={onPass}
        className="flex min-h-28 flex-1 items-center justify-center gap-5 rounded bg-pass font-head text-6xl font-bold text-white hover:bg-[#085a38]"
      >
        <Icon name="check" size={64} strokeWidth={3} />
        {t("pass")}
      </button>
      <div>
        <p className="mb-2 text-lg font-semibold">{t("defects")}</p>
        <DefectChoice state={state} onDefect={onDefect} />
      </div>
    </div>
  );
}

export function DefectChoice({ state, onDefect }: { state: StationState; onDefect: (code: string) => void }) {
  const t = useTranslations("station.defects");
  if (!state.defects.length) return <p className="text-lg text-ink-2">{t("none")}</p>;
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
      {state.defects.map((defect) => (
        <li key={defect.code}>
          <button
            type="button"
            onClick={() => onDefect(defect.code)}
            className="flex min-h-16 w-full items-center gap-3 rounded border-2 border-stop bg-white px-4 py-2 text-left text-lg leading-tight font-semibold text-ink hover:bg-stop-soft"
          >
            <Mark tone="stop" size={14} className="text-stop" />
            {defect.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ArmedFace({
  flow,
  state,
  onCancel,
}: {
  flow: Extract<Flow, { at: "armed" }>;
  state: StationState;
  onCancel: () => void;
}) {
  const t = useTranslations("station.armed");
  return (
    <div className="flex h-full min-h-72 flex-col justify-center gap-6 border-[12px] border-stop bg-sheet p-6 sm:p-10">
      <p className="font-head text-3xl font-semibold text-stop sm:text-4xl">
        {state.defects.find((d) => d.code === flow.defectCode)?.name ?? flow.defectCode}
      </p>
      <p className="font-head text-5xl leading-none font-bold sm:text-6xl">{t("title")}</p>
      <BigButton look="line" onClick={onCancel} className="self-start">
        {t("cancel")}
      </BigButton>
    </div>
  );
}

export function useClock(zone: string) {
  const format = useFormatter();
  return (at: number) =>
    format.dateTime(new Date(at), { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone });
}
