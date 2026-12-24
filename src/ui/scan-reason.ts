import { useTranslations } from "next-intl";
import type { Detail, RejectReason } from "@/domain/scan";
import type { LocalReason } from "@/terminal/protocol";

export type Explanation = { title: string; body: string; extra: string | null };
type Translate = ReturnType<typeof useTranslations<"scan.reasons">>;

const VALUES = ["order", "running", "line", "step", "stations", "item", "lot", "why", "silent"] as const;

/** One wording for a refusal, wherever it is shown: station, office, unit history and the home page. */
export function explainReason(t: Translate, reason: RejectReason | LocalReason, detail: Detail): Explanation {
  const values = Object.fromEntries(VALUES.map((key) => [key, String(detail[key] ?? "–")])) as Record<
    (typeof VALUES)[number],
    string
  >;
  let extra: string | null = null;
  if (reason === "step_skipped" && detail.silent) extra = t("step_skipped.silent", values);
  if (reason === "lot_blocked" && detail.why) extra = t("lot_blocked.why", values);
  return { title: t(`${reason}.title`), body: t(`${reason}.body`, values), extra };
}

export function useScanReason() {
  const t = useTranslations("scan.reasons");
  return (reason: RejectReason | LocalReason, detail: Detail) => explainReason(t, reason, detail);
}
