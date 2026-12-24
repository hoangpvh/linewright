"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useId } from "react";
import type { UnitStatus } from "@/server/db/schema";

const ORDER: UnitStatus[] = ["waiting", "in_process", "in_repair", "completed", "scrapped", "voided"];

export function UnitFilter({
  path,
  status,
  counts,
  total,
}: {
  path: string;
  status: UnitStatus | null;
  counts: Partial<Record<UnitStatus, number>>;
  total: number;
}) {
  const t = useTranslations("orders");
  const common = useTranslations("common");
  const router = useRouter();
  const id = useId();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {common("status")}
      </label>
      <select
        id={id}
        className="control min-h-9! w-auto! py-1!"
        value={status ?? ""}
        onChange={(e) =>
          router.push(e.target.value ? `${path}?status=${e.target.value}` : path, { scroll: false })
        }
      >
        <option value="">
          {t("every_status")} ({total})
        </option>
        {ORDER.filter((s) => counts[s] || s === status).map((s) => (
          <option key={s} value={s}>
            {common(`unit_status.${s}`)} ({counts[s] ?? 0})
          </option>
        ))}
      </select>
    </div>
  );
}
