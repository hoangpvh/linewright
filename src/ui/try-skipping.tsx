"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { decideUnitScan, type Step, type UnitView } from "@/domain/scan";
import { Button } from "./button";
import { cx } from "./cx";
import { Code } from "./layout";
import { RouteRail } from "./route-rail";
import { useScanReason } from "./scan-reason";
import { Mark } from "./status";

const STATIONS = ["ASM-1", "ASM-2", "TST-1", "PAK-1"] as const;
const KEYS = ["s10", "s20", "s30", "s40"] as const;

const fresh: UnitView = {
  serial: "WO2612-002-0042",
  status: "waiting",
  nextSeq: 10,
  reworkCount: 0,
  orderId: "order",
  orderCode: "WO2612-002",
  orderOpen: true,
  lineId: "line",
  lineCode: "L1",
};

type Outcome = { ok: boolean; title: string; body: string } | null;

export function TrySkipping() {
  const t = useTranslations("landing.try");
  const explain = useScanReason();
  const [unit, setUnit] = useState(fresh);
  const [scans, setScans] = useState(0);
  const [outcome, setOutcome] = useState<Outcome>(null);

  const steps: Step[] = KEYS.map((key, i) => ({
    seq: (i + 1) * 10,
    name: t(`steps.${key}`),
    kind: i === 2 ? "inspect" : "process",
    stationIds: [STATIONS[i]!],
    stationCodes: [STATIONS[i]!],
  }));

  const scan = (station: string) => {
    const decision = decideUnitScan({
      result: "pass",
      unit,
      station: { id: station, lineId: "line", currentOrder: { id: "order", code: "WO2612-002" } },
      steps,
      materials: [],
      loaded: [],
    });
    setScans((n) => n + 1);
    if (!decision.ok) {
      const { title, body } = explain(decision.reason, decision.detail);
      setOutcome({ ok: false, title, body });
      return;
    }
    const next = steps.find((s) => s.seq === decision.change.nextSeq);
    setUnit({ ...unit, status: decision.change.status, nextSeq: decision.change.nextSeq });
    setOutcome({
      ok: true,
      title: t("passed", { step: decision.step.name }),
      body: next ? t("next", { step: next.name, stations: next.stationCodes.join(", ") }) : t("finished"),
    });
  };

  const tone = outcome === null ? "idle" : outcome.ok ? "pass" : "stop";
  return (
    <div className="rounded border border-ink bg-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-rule px-5 py-3">
        <Code className="text-lg">{unit.serial}</Code>
        <button
          type="button"
          className="text-sm underline disabled:invisible"
          disabled={outcome === null}
          onClick={() => {
            setUnit(fresh);
            setOutcome(null);
          }}
        >
          {t("reset")}
        </button>
      </div>
      <div className="overflow-x-auto px-5 pt-3 pb-5">
        <RouteRail
          label={unit.serial}
          steps={steps.map((s) => ({
            ...s,
            below: <Code>{s.stationCodes[0]}</Code>,
            state:
              unit.nextSeq === null || s.seq < unit.nextSeq
                ? "done"
                : s.seq === unit.nextSeq
                  ? "here"
                  : "ahead",
          }))}
        />
      </div>
      <div
        key={scans}
        role="status"
        className={cx(
          "flex min-h-28 items-start gap-4 px-5 py-4 motion-safe:animate-[verdict_160ms_ease-out]",
          tone === "idle" && "bg-steel text-on-steel",
          tone === "pass" && "bg-pass text-white",
          tone === "stop" && "bg-stop text-white",
        )}
      >
        <Mark tone={tone} size={26} className="mt-1" />
        <div>
          <p className="font-head text-2xl font-semibold">{outcome?.title ?? t("idle")}</p>
          {outcome && <p className="mt-1">{outcome.body}</p>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 p-5 sm:grid-cols-4">
        {STATIONS.map((station) => (
          <Button key={station} look="line" onClick={() => scan(station)} className="bg-sheet px-2! text-sm!">
            {t("scan_at", { station })}
          </Button>
        ))}
      </div>
    </div>
  );
}
