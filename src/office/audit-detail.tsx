import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Day } from "@/ui/when";

const FIELDS = [
  "name",
  "item",
  "line",
  "qty",
  "dueDate",
  "version",
  "bom",
  "routing",
  "lines",
  "steps",
  "shiftTarget",
  "stallMinutes",
  "startMinute",
  "endMinute",
  "breakStartMinute",
  "breakMinutes",
  "role",
  "active",
  "reason",
  "defect",
  "step",
  "cause",
  "voided",
  "device",
  "timezone",
] as const;
type Field = (typeof FIELDS)[number];

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** What an entry of the audit log recorded, in words. Notes about new records are left to the action itself. */
export function AuditDetail({ action, detail }: { action: string; detail: Record<string, unknown> }) {
  const t = useTranslations("audit.fields");
  const common = useTranslations("common");
  const reasons = useTranslations("scan.reasons");
  const format = useFormatter();

  const text = (field: Field, value: unknown): ReactNode => {
    if (field === "dueDate") return <Day day={String(value)} />;
    if (field === "active") return t(value ? "yes" : "no");
    if (field === "role") return common(`roles.${value}` as "roles.admin");
    if (field === "reason" && action.startsWith("scan."))
      return reasons(`${value}.title` as "unknown_label.title");
    if (field === "startMinute" || field === "endMinute" || field === "breakStartMinute")
      return clock(Number(value));
    return typeof value === "number" ? format.number(value) : String(value);
  };

  const known = FIELDS.filter((field) => detail[field] !== undefined && detail[field] !== null);
  return known
    .filter((field) => detail[field] !== "" && !(field === "breakMinutes" && detail[field] === 0))
    .map((field, index) => (
      <span key={field}>
        {index > 0 && ", "}
        {t(field)}: {text(field, detail[field])}
      </span>
    ));
}
