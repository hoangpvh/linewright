import { useTranslations } from "next-intl";
import type { StationSignal } from "@/domain/board";
import { Status, type Tone } from "@/ui/status";

export const SIGNAL_TONES: Record<StationSignal, Tone> = {
  running: "pass",
  stalled: "stop",
  starved: "wait",
  offline: "info",
  idle: "idle",
};

export function Signal({ signal }: { signal: StationSignal }) {
  const t = useTranslations("common.signals");
  return <Status tone={SIGNAL_TONES[signal]}>{t(signal)}</Status>;
}
