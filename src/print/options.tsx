import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/ui/button";
import { type LabelSize, labelSizes } from "./sheet";
import { type SymbolKind, symbols } from "./symbol";

/** A plain GET form: the choice is part of the address, so it can be bookmarked for a label printer. */
export function LabelOptions({
  action,
  hidden,
  size,
  symbol,
  children,
}: {
  action: string;
  hidden: Record<string, string>;
  size: LabelSize;
  symbol: SymbolKind;
  children: ReactNode;
}) {
  const t = useTranslations("print");
  return (
    <form
      action={action}
      className="flex flex-wrap items-end gap-4 rounded border border-rule bg-panel px-5 py-4 print:hidden"
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {children}
      <label className="flex flex-col text-sm font-semibold">
        {t("size")}
        <select name="size" defaultValue={size} className="control mt-1.5">
          {labelSizes.map((s) => (
            <option key={s} value={s}>
              {t(`sizes.${s}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col text-sm font-semibold">
        {t("symbol")}
        <select name="symbol" defaultValue={symbol} className="control mt-1.5">
          {symbols.map((s) => (
            <option key={s} value={s}>
              {t(`symbols.${s}`)}
            </option>
          ))}
        </select>
      </label>
      <Button type="submit" look="line">
        {t("apply")}
      </Button>
    </form>
  );
}

export function NumberOption({
  name,
  label,
  value,
  max,
}: {
  name: string;
  label: string;
  value: number;
  max: number;
}) {
  return (
    <label className="flex flex-col text-sm font-semibold">
      {label}
      <input
        name={name}
        type="number"
        min={1}
        max={max}
        defaultValue={value}
        className="control mt-1.5 w-28!"
      />
    </label>
  );
}
