"use client";

import { useFormatter, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import {
  type BoardSnapshot,
  type BoardStation,
  expectedNow,
  hourBars,
  type StationSignal,
  shiftWindow,
  stationSignals,
  yieldPercent,
} from "@/domain/board";
import { onBreak } from "@/domain/shift";
import { LanguageSwitch } from "@/i18n/language-switch";
import { SIGNAL_TONES } from "@/office/signal";
import { useWakeLock } from "@/terminal/use-terminal";
import { LinkButton } from "@/ui/button";
import { cx } from "@/ui/cx";
import { Code } from "@/ui/layout";
import { Narrow } from "@/ui/narrow";
import { Mark, type Tone } from "@/ui/status";
import type { Feed } from "./follow";
import { useBoard } from "./use-board";

const LIT: Record<Tone, string> = {
  pass: "text-pass-lit",
  stop: "text-stop-lit",
  wait: "text-wait-fill",
  info: "text-info-lit",
  idle: "text-on-steel-2",
};

function useClock(zone: string) {
  const format = useFormatter();
  return (at: number) =>
    format.dateTime(new Date(at), { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone });
}

export function LiveBoard({
  initial,
  source,
  officeHref,
}: {
  initial: BoardSnapshot;
  source: string;
  officeHref?: string;
}) {
  const t = useTranslations("board");
  const { board, now, feed, gone } = useBoard(initial, source);
  useWakeLock();
  if (gone) {
    return (
      <Narrow>
        <h1 className="text-4xl">{t("gone")}</h1>
        <p className="mt-4 mb-6 text-ink-2">{t("gone_body")}</p>
        <LinkButton href="/pair">{t("office")}</LinkButton>
      </Narrow>
    );
  }
  return (
    <div className="wall-screen flex min-h-dvh flex-col bg-steel text-on-steel lg:h-dvh">
      <Header board={board} now={now} feed={feed} officeHref={officeHref} />
      <main className="grid min-h-0 flex-1 gap-px bg-steel-3 lg:grid-rows-[minmax(0,1.15fr)_auto_minmax(0,1fr)]">
        <div className="grid gap-px lg:grid-cols-[1.55fr_1fr]">
          <Output board={board} now={now} />
          <Quality board={board} />
        </div>
        <Stations board={board} now={now} />
        <div className="grid min-h-0 gap-px lg:grid-cols-[1.55fr_1fr_1fr]">
          <Hours board={board} now={now} />
          <Defects board={board} />
          <Orders board={board} />
        </div>
      </main>
    </div>
  );
}

function Header({
  board,
  now,
  feed,
  officeHref,
}: {
  board: BoardSnapshot;
  now: number;
  feed: Feed;
  officeHref?: string;
}) {
  const t = useTranslations("board");
  const clock = useClock(board.workspace.timezone);
  const lost = feed === "lost";
  const { shift } = board;
  const resting = shift && onBreak(shiftWindow(shift), new Date(now));
  const over = shift && now >= shift.end;
  return (
    <header className="flex flex-wrap items-center gap-x-8 gap-y-2 px-6 py-3">
      <h1 className="flex min-w-0 items-baseline gap-4">
        <Code className="text-4xl font-bold">{board.line.code}</Code>
        <span className="text-3xl">{board.line.name}</span>
      </h1>
      <p className="text-xl text-on-steel-2">
        {!shift
          ? t("no_shift")
          : over
            ? t("shift_over", { name: shift.name })
            : t("shift", { name: shift.name, from: clock(shift.start), to: clock(shift.end) })}
        {resting && <strong className="ml-3 text-wait-fill">{t("break")}</strong>}
      </p>
      <p
        role="status"
        className={cx(
          "ml-auto flex items-center gap-2.5 text-xl font-semibold",
          lost && "bg-info px-3 py-1 text-white",
        )}
      >
        <Mark tone={lost ? "info" : "pass"} size={18} className={lost ? "" : "text-pass-lit"} />
        {lost ? t("reconnecting", { time: clock(board.at) }) : t(feed)}
      </p>
      <Controls officeHref={officeHref} />
      <p className="font-head text-5xl font-bold tabular-nums">{clock(now)}</p>
    </header>
  );
}

function Controls({ officeHref }: { officeHref?: string }) {
  const t = useTranslations("board");
  const [canFill, setCanFill] = useState(false);
  useEffect(() => {
    const update = () => setCanFill(document.fullscreenEnabled && !document.fullscreenElement);
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  const button =
    "inline-flex min-h-9 items-center rounded border border-steel-3 px-3 text-sm font-semibold no-underline hover:border-on-steel-2";
  return (
    <div className="flex items-center gap-2 text-on-steel-2">
      {canFill && (
        <button
          type="button"
          className={button}
          onClick={() => void document.documentElement.requestFullscreen()}
        >
          {t("fullscreen")}
        </button>
      )}
      {officeHref ? (
        <a href={officeHref} className={button}>
          {t("office")}
        </a>
      ) : (
        <LanguageSwitch />
      )}
    </div>
  );
}

function Cell({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("flex min-h-0 min-w-0 flex-col bg-steel px-6 py-4", className)}>
      {title && <h2 className="mb-2 font-sans text-xl font-normal text-on-steel-2">{title}</h2>}
      {children}
    </section>
  );
}

function Output({ board, now }: { board: BoardSnapshot; now: number }) {
  const t = useTranslations("board");
  const expected = expectedNow(board, now);
  const target = board.shift?.target ?? 0;
  const gap = expected === null ? 0 : board.output - expected;
  const share = (n: number) => `${Math.min(100, target ? (100 * n) / target : 0)}%`;
  return (
    <Cell title={t("output")}>
      <div className="flex flex-1 flex-wrap items-center gap-x-10 gap-y-3">
        <p className="font-head text-[9rem] leading-[0.8] font-bold tabular-nums lg:text-[13rem]">
          {board.output}
        </p>
        <div>
          <p className="text-3xl text-on-steel-2">{t("target", { target })}</p>
          {expected === null ? (
            <p className="mt-2 text-3xl">{t("no_plan")}</p>
          ) : (
            <>
              <p className="mt-2 text-3xl">{t("should_be", { expected })}</p>
              <p
                className={cx(
                  "mt-2 flex items-center gap-4 font-head text-6xl font-bold",
                  gap < 0 ? LIT.wait : LIT.pass,
                )}
              >
                <Mark tone={gap < 0 ? "wait" : "pass"} size={42} />
                {gap < 0 ? t("behind", { n: -gap }) : gap ? t("ahead", { n: gap }) : t("on_plan")}
              </p>
            </>
          )}
        </div>
      </div>
      <div aria-hidden="true" className="relative mt-5 mb-2 h-5 bg-steel-3">
        <span className="absolute inset-y-0 left-0 bg-on-steel-2" style={{ width: share(board.output) }} />
        {expected !== null && (
          <span className="absolute -inset-y-2.5 w-1.5 bg-white" style={{ left: share(expected) }} />
        )}
      </div>
    </Cell>
  );
}

function Quality({ board }: { board: BoardSnapshot }) {
  const t = useTranslations("board");
  const format = useFormatter();
  const clean = yieldPercent(board.finishedClean, board.finished);
  const small = (label: string, n: number, tone: Tone) => (
    <div>
      <p className="text-lg leading-tight text-on-steel-2">{label}</p>
      <p className={cx("mt-1 font-head text-6xl font-bold tabular-nums", n > 0 && LIT[tone])}>{n}</p>
    </div>
  );
  return (
    <Cell title={t("fpy")}>
      <div className="flex flex-1 flex-col justify-center">
        <p className="font-head text-[7rem] leading-[0.85] font-bold tabular-nums">
          {clean === null ? "–" : `${format.number(clean)}%`}
        </p>
        <p className="mt-2 text-lg text-on-steel-2">{t("fpy_note")}</p>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-4 border-t border-steel-3 pt-3">
        {small(t("in_repair"), board.inRepair, "wait")}
        {small(t("scrapped"), board.scrapped, "stop")}
        {small(t("held"), board.held, "info")}
      </div>
    </Cell>
  );
}

const STATION_GROUND: Record<StationSignal, string> = {
  running: "bg-steel-2",
  idle: "bg-steel-2",
  starved: "bg-steel-2",
  stalled: "bg-stop text-white",
  offline: "bg-info text-white",
};

function Stations({ board, now }: { board: BoardSnapshot; now: number }) {
  const t = useTranslations("board");
  const signals = stationSignals(board, now);
  return (
    <section className="bg-steel px-6 py-4">
      <h2 className="sr-only">{t("stations")}</h2>
      {board.stations.length ? (
        <ol className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-flow-col lg:grid-cols-none lg:auto-cols-fr">
          {board.stations.map((station) => (
            <StationCell key={station.id} station={station} signal={signals.get(station.id)!} now={now} />
          ))}
        </ol>
      ) : (
        <p className="text-2xl text-on-steel-2">{t("no_stations")}</p>
      )}
    </section>
  );
}

function StationCell({
  station,
  signal,
  now,
}: {
  station: BoardStation;
  signal: StationSignal;
  now: number;
}) {
  const t = useTranslations("board");
  const signals = useTranslations("common.signals");
  const filled = signal === "stalled" || signal === "offline";
  const quiet = station.lastScanAt === null ? null : Math.floor((now - station.lastScanAt) / 60_000);
  return (
    <li className="group relative">
      <span
        aria-hidden="true"
        className="absolute top-3 -right-3 left-0 h-0.5 bg-steel-3 group-last:right-0"
      />
      <span
        aria-hidden="true"
        className={cx(
          "relative ml-4 block size-6 border-2 border-on-steel-2 bg-steel",
          station.inspects && "rotate-45 scale-[0.85]",
        )}
      />
      <div className={cx("mt-2.5 px-4 py-3", STATION_GROUND[signal])}>
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <Code className="text-3xl font-bold whitespace-nowrap">{station.code}</Code>
          <span className={cx("text-lg tabular-nums", !filled && "text-on-steel-2")}>
            {t("passed", { n: station.passed })}
          </span>
        </p>
        <p className={cx("truncate text-lg", !filled && "text-on-steel-2")}>{station.name}</p>
        <p
          className={cx(
            "mt-2 flex items-center gap-2.5 text-2xl font-semibold",
            !filled && LIT[SIGNAL_TONES[signal]],
          )}
        >
          <Mark tone={SIGNAL_TONES[signal]} size={20} />
          {signals(signal)}
        </p>
        <p className={cx("text-lg", !filled && "text-on-steel-2")}>
          {signal === "stalled" && quiet !== null
            ? t("quiet", { minutes: quiet })
            : t("waiting", { n: station.waiting })}
        </p>
      </div>
    </li>
  );
}

function Hours({ board, now }: { board: BoardSnapshot; now: number }) {
  const t = useTranslations("board");
  const clock = useClock(board.workspace.timezone);
  const bars = hourBars(board, now);
  const top = Math.max(1, ...bars.flatMap((bar) => [bar.output, bar.plan]));
  const height = (n: number) => `${(100 * n) / top}%`;
  return (
    <Cell title={t("hours")}>
      <ol className="flex min-h-48 flex-1 gap-2 lg:min-h-0">
        {bars.map((bar) => (
          <li key={bar.start} className="flex min-w-0 flex-1 flex-col">
            <span className="sr-only">
              {t("hour_text", { hour: clock(bar.start), output: bar.output, plan: bar.plan })}
            </span>
            <div aria-hidden="true" className="relative mt-8 flex-1 border-b-2 border-on-steel-2">
              {bar.state !== "ahead" && (
                <>
                  <span
                    className={cx(
                      "absolute inset-x-[18%] bottom-0 rounded-t",
                      bar.state === "running" ? "bg-ink-3" : "bg-on-steel-2",
                    )}
                    style={{ height: height(bar.output) }}
                  />
                  <span
                    className="absolute inset-x-0 text-center text-xl font-semibold tabular-nums"
                    style={{ bottom: `calc(${height(Math.max(bar.output, bar.plan))} + 0.35rem)` }}
                  >
                    {bar.output}
                  </span>
                </>
              )}
              {bar.plan > 0 && (
                <span className="absolute inset-x-[4%] h-1 bg-white" style={{ bottom: height(bar.plan) }} />
              )}
            </div>
            <span
              aria-hidden="true"
              className="pt-1 text-center text-[0.65rem] text-on-steel-2 tabular-nums sm:text-lg"
            >
              {clock(bar.start)}
            </span>
          </li>
        ))}
      </ol>
      <p aria-hidden="true" className="mt-1 flex items-center gap-2 text-lg text-on-steel-2">
        <span className="h-1 w-8 bg-white" />
        {t("plan_mark")}
      </p>
    </Cell>
  );
}

function Defects({ board }: { board: BoardSnapshot }) {
  const t = useTranslations("board");
  const most = Math.max(1, ...board.defects.map((defect) => defect.count));
  return (
    <Cell title={t("defects")}>
      {board.defects.length ? (
        <ol className="flex flex-col gap-2.5">
          {board.defects.slice(0, 5).map((defect) => (
            <li key={defect.code}>
              <p className="flex justify-between gap-3 text-xl leading-tight">
                <span className="truncate">{defect.name}</span>
                <strong className="tabular-nums">{defect.count}</strong>
              </p>
              <span
                aria-hidden="true"
                className="mt-1 block h-2 rounded-r bg-on-steel-2"
                style={{ width: `${(100 * defect.count) / most}%` }}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="flex items-center gap-3 text-2xl">
          <Mark tone="pass" size={20} className={LIT.pass} />
          {t("no_defects")}
        </p>
      )}
    </Cell>
  );
}

function Orders({ board }: { board: BoardSnapshot }) {
  const t = useTranslations("board");
  return (
    <Cell title={t("orders")}>
      {board.orders.length ? (
        <ul className="flex flex-col gap-4">
          {board.orders.map((order) => (
            <li key={order.code}>
              <p className="flex items-baseline justify-between gap-3">
                <Code className="text-2xl font-bold">{order.code}</Code>
                <span className="text-xl tabular-nums">
                  {t("order_progress", { done: order.completed, qty: order.qty })}
                </span>
              </p>
              <p className="truncate text-lg text-on-steel-2">{order.itemName}</p>
              <div aria-hidden="true" className="mt-1.5 h-2 bg-steel-3">
                <div
                  className="h-full bg-on-steel-2"
                  style={{ width: `${(100 * order.completed) / order.qty}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-2xl text-on-steel-2">{t("no_orders")}</p>
      )}
    </Cell>
  );
}
