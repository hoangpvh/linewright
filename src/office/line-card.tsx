import { useFormatter, useTranslations } from "next-intl";
import { type BoardSnapshot, expectedNow, stationSignals, yieldPercent } from "@/domain/board";
import { LinkButton } from "@/ui/button";
import { cx } from "@/ui/cx";
import { Code, Panel } from "@/ui/layout";
import { Status } from "@/ui/status";
import { Signal } from "./signal";

export function PlanGap({ output, expected }: { output: number; expected: number }) {
  const t = useTranslations("office.overview");
  const gap = output - expected;
  if (gap < 0) return <Status tone="wait">{t("behind", { n: -gap })}</Status>;
  return <Status tone="pass">{gap ? t("ahead", { n: gap }) : t("on_plan")}</Status>;
}

export function LineCard({ board, href }: { board: BoardSnapshot; href: string }) {
  const t = useTranslations("office.overview");
  const common = useTranslations("common");
  const format = useFormatter();
  const expected = expectedNow(board);
  const clean = yieldPercent(board.finishedClean, board.finished);
  const signals = stationSignals(board, board.at);
  const target = board.shift?.target ?? 0;
  const share = (n: number) => `${Math.min(100, target ? (100 * n) / target : 0)}%`;
  return (
    <Panel
      title={
        <>
          <Code className="mr-2 text-xl">{board.line.code}</Code>
          {board.line.name}
        </>
      }
      actions={
        <LinkButton href={href} look="line" size="sm">
          {t("open_board")}
        </LinkButton>
      }
    >
      <div className="grid gap-x-8 gap-y-5 sm:grid-cols-[auto_1fr_auto]">
        <div>
          <p className="text-sm text-ink-2">{t("output")}</p>
          <p className="font-head text-6xl font-bold tabular-nums">{board.output}</p>
          <p className="text-sm text-ink-2">{t("of_target", { target })}</p>
        </div>
        <div className="flex min-w-0 flex-col justify-end gap-2">
          {expected === null ? (
            <p className="text-ink-2">{t("no_shift", { name: board.shift?.name ?? "–" })}</p>
          ) : (
            <p className="flex flex-wrap gap-x-4">
              <span className="font-semibold">{t("should_be", { expected })}</span>
              <PlanGap output={board.output} expected={expected} />
            </p>
          )}
          <div aria-hidden="true" className="relative h-4 bg-rule">
            <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: share(board.output) }} />
            {expected !== null && (
              <span className="absolute -inset-y-1.5 w-0.5 bg-stop" style={{ left: share(expected) }} />
            )}
          </div>
        </div>
        <div>
          <p className="text-sm text-ink-2">{t("fpy")}</p>
          <p className={cx("font-head text-6xl font-bold tabular-nums", clean === null && "text-ink-3")}>
            {clean === null ? "–" : `${format.number(clean)}%`}
          </p>
        </div>
      </div>
      <ul className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-px border border-rule bg-rule">
        {board.stations.map((station) => (
          <li key={station.id} className="bg-sheet px-3 py-2.5">
            <p className="flex items-baseline justify-between gap-2">
              <Code className="font-bold">{station.code}</Code>
              <span className="text-sm text-ink-2 tabular-nums">
                {common("waiting", { n: station.waiting })}
              </span>
            </p>
            <Signal signal={signals.get(station.id)!} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
