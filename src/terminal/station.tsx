"use client";

import { useTranslations } from "next-intl";
import { lazy, Suspense, useState } from "react";
import { LinkButton } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { Code } from "@/ui/layout";
import { Narrow } from "@/ui/narrow";
import { Mark, Notice } from "@/ui/status";
import { BigButton } from "./big-button";
import { LateDialog, OperatorDialog, SettingsDialog, TypingDialog } from "./dialogs";
import type { Snapshot } from "./engine";
import { findOrder, type Input, whatIsMissing } from "./flow";
import { ArmedFace, DefectChoice, JudgeFace, OrderChoice, ReadyFace, VerdictFace } from "./panel";
import type { StationState } from "./protocol";
import { MaterialSection, OrderSection, RecentSection, SampleSection } from "./side";
import { useStation } from "./use-station";
import { type Terminal, useOfflinePage, useTerminal, useWakeLock } from "./use-terminal";

const Camera = lazy(() => import("./camera"));
const MUTED_KEY = "station-muted";
const ACTION = "flex-col gap-1! px-2! py-2 text-base! sm:flex-row sm:gap-3! sm:text-xl!";

export function Station({ terminalId }: { terminalId: string }) {
  const t = useTranslations("station");
  const { terminal, snapshot } = useTerminal(terminalId);
  if (snapshot?.revoked) return <Revoked unsent={snapshot.queued} />;
  if (!terminal || !snapshot?.state) {
    return (
      <Narrow>
        <p role="status" className="font-head text-3xl">
          {t("loading")}
        </p>
        {snapshot?.ready && !snapshot.online && (
          <Notice tone="wait" title={t("status.offline")}>
            <BigButton look="line" className="mt-3" onClick={() => void terminal?.engine.retryNow()}>
              {t("status.send_now")}
            </BigButton>
          </Notice>
        )}
      </Narrow>
    );
  }
  return <Workplace terminal={terminal} snapshot={snapshot} state={snapshot.state} />;
}

function Revoked({ unsent }: { unsent: number }) {
  const t = useTranslations("station.revoked");
  return (
    <Narrow>
      <h1 className="text-4xl">{t("title")}</h1>
      <p className="mt-4 text-ink-2">{t("body")}</p>
      {unsent > 0 && <p className="mt-3 font-semibold text-stop">{t("unsent", { n: unsent })}</p>}
      <LinkButton href="/pair" className="mt-6">
        {t("button")}
      </LinkButton>
    </Narrow>
  );
}

type Window = "operator" | "order" | "defect" | "typing" | "late" | "settings" | null;

function Workplace({
  terminal,
  snapshot,
  state,
}: {
  terminal: Terminal;
  snapshot: Snapshot;
  state: StationState;
}) {
  const t = useTranslations("station");
  const { engine } = terminal;
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTED_KEY) === "yes");
  const [window, setWindow] = useState<Window>(null);
  const [camera, setCamera] = useState(false);
  const offlineReady = useOfflinePage();
  useWakeLock();
  const { flow, verdict, scan, give } = useStation(terminal, snapshot, muted, () => setWindow(null));

  const order = findOrder(state, snapshot.runningOrder);
  const missing = whatIsMissing(state, order, {
    signedIn: snapshot.operator !== null,
    online: snapshot.online,
  });
  const close = () => setWindow(null);
  const choose = (input: Input) => {
    close();
    void give(input);
  };
  const startOrder = (code: string) => choose({ kind: "order", code });

  return (
    <div className="flex min-h-dvh flex-col bg-ground lg:h-dvh">
      <TopBar
        snapshot={snapshot}
        state={state}
        onOperator={() => setWindow("operator")}
        onSettings={() => setWindow("settings")}
      />
      {!snapshot.online && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-info px-5 py-2.5 text-lg text-white">
          <Icon name="offline" size={28} />
          <p className="min-w-60 flex-1">{t("status.offline_note")}</p>
          <button
            type="button"
            className="min-h-11 font-semibold underline"
            onClick={() => void engine.retryNow()}
          >
            {t("status.send_now")}
          </button>
        </div>
      )}
      {snapshot.attention.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b-2 border-stop bg-stop-soft px-5 py-2.5 text-lg">
          <Mark tone="stop" size={18} className="text-stop" />
          <p className="flex-1 font-semibold">{t("late.banner", { n: snapshot.attention.length })}</p>
          <button
            type="button"
            className="min-h-11 font-semibold underline"
            onClick={() => setWindow("late")}
          >
            {t("late.show")}
          </button>
        </div>
      )}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col lg:overflow-y-auto">
          {camera && (
            <Suspense fallback={<div className="h-56 bg-ink" />}>
              <Camera onCode={(text) => void scan(text)} />
            </Suspense>
          )}
          <div role="status" aria-live="assertive" className="flex-1">
            {verdict ? (
              <VerdictFace
                key={`${verdict.kind}-${snapshot.recent[0]?.id}`}
                verdict={verdict}
                state={state}
              />
            ) : flow.at === "judging" ? (
              <JudgeFace
                serial={flow.serial}
                state={state}
                onPass={() => void give({ kind: "pass" })}
                onDefect={(code) => void give({ kind: "defect", code })}
                onCancel={() => void give({ kind: "cancel" })}
              />
            ) : flow.at === "armed" ? (
              <ArmedFace flow={flow} state={state} onCancel={() => void give({ kind: "cancel" })} />
            ) : (
              <ReadyFace
                missing={missing}
                order={order}
                snapshot={snapshot}
                onOperator={() => setWindow("operator")}
                onOrder={startOrder}
              />
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 bg-steel p-2">
            <BigButton look="bar" className={ACTION} onClick={() => setWindow("defect")}>
              <Mark tone="stop" size={16} className="text-stop-lit" />
              {t("actions.defect")}
            </BigButton>
            <BigButton look="bar" className={ACTION} onClick={() => setWindow("typing")}>
              <Icon name="keyboard" size={26} />
              {t("actions.type")}
            </BigButton>
            <BigButton look="bar" className={ACTION} aria-pressed={camera} onClick={() => setCamera(!camera)}>
              <Icon name="camera" size={26} />
              {camera ? t("actions.camera_off") : t("actions.camera")}
            </BigButton>
          </div>
        </main>
        <aside className="border-rule bg-panel lg:w-88 lg:overflow-y-auto lg:border-l">
          <SampleSection state={state} onScan={(serial) => void scan(serial)} />
          <OrderSection order={order} onChange={() => setWindow("order")} />
          {order && <MaterialSection order={order} state={state} />}
          <RecentSection snapshot={snapshot} state={state} />
        </aside>
      </div>

      <OperatorDialog
        open={window === "operator"}
        onClose={close}
        state={state}
        operator={snapshot.operator}
        engine={engine}
      />
      <Dialog open={window === "order"} onClose={close} title={t("order.choose")}>
        {state.orders.length ? (
          <OrderChoice orders={state.orders} current={snapshot.runningOrder} onOrder={startOrder} />
        ) : (
          <p className="text-lg text-ink-2">{t("missing.order.none")}</p>
        )}
      </Dialog>
      <Dialog open={window === "defect"} onClose={close} title={t("defects.title")} wide>
        <DefectChoice state={state} onDefect={(code) => choose({ kind: "defect", code })} />
      </Dialog>
      <TypingDialog
        open={window === "typing"}
        onClose={close}
        orderCode={snapshot.runningOrder}
        onCode={(code) => void scan(code)}
      />
      <LateDialog
        open={window === "late"}
        onClose={close}
        entries={snapshot.attention}
        state={state}
        engine={engine}
      />
      <SettingsDialog
        open={window === "settings"}
        onClose={close}
        online={snapshot.online}
        muted={muted}
        onMute={(next) => {
          localStorage.setItem(MUTED_KEY, next ? "yes" : "no");
          setMuted(next);
        }}
        offlineReady={offlineReady}
      />
    </div>
  );
}

function TopBar({
  snapshot,
  state,
  onOperator,
  onSettings,
}: {
  snapshot: Snapshot;
  state: StationState;
  onOperator: () => void;
  onSettings: () => void;
}) {
  const t = useTranslations("station");
  return (
    <header className="flex flex-wrap items-center gap-x-6 gap-y-2 bg-steel px-5 py-2.5 text-on-steel">
      <h1 className="mr-auto min-w-0">
        <Code className="text-4xl font-bold">{state.station.code}</Code>
        <span className="sr-only font-sans text-lg font-normal text-on-steel-2 sm:not-sr-only sm:ml-4!">
          {state.station.name}, {state.line.name}
        </span>
      </h1>
      <p role="status" className="flex items-center gap-2.5 text-lg font-semibold">
        <Mark
          tone={snapshot.online ? "pass" : "info"}
          size={16}
          className={snapshot.online ? "text-pass-lit" : "text-info-lit"}
        />
        {snapshot.online ? t("status.online") : t("status.offline")}
        {(snapshot.queued > 1 || (snapshot.queued > 0 && !snapshot.online)) && (
          <span className="font-normal">({t("status.queued", { n: snapshot.queued })})</span>
        )}
      </p>
      <BigButton look="bar" className="min-h-14! flex-1 px-4! sm:flex-none" onClick={onOperator}>
        <Icon name="person" size={26} />
        {snapshot.operator?.name ?? t("operator.none")}
      </BigButton>
      <BigButton look="bar" className="min-h-14! px-4!" aria-label={t("actions.menu")} onClick={onSettings}>
        <Icon name="menu" size={26} />
      </BigButton>
    </header>
  );
}
