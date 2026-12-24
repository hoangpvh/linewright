"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { normalizeCode } from "@/domain/codes";

/** On a full bench, scanning a unit jumps to its card. */
export function UnitFinder({ serials }: { serials: string[] }) {
  const t = useTranslations("repair");
  const common = useTranslations("common");
  const [missing, setMissing] = useState<string | null>(null);
  return (
    <form
      className="w-72"
      onSubmit={(event) => {
        event.preventDefault();
        const input = event.currentTarget.elements.namedItem("serial") as HTMLInputElement;
        const serial = normalizeCode(input.value);
        const found = serials.includes(serial);
        setMissing(found || !serial ? null : serial);
        if (found) window.location.hash = serial;
        input.select();
      }}
    >
      <label className="text-sm font-semibold">
        {t("find")}
        <input name="serial" className="control mt-1 font-code uppercase" autoComplete="off" />
      </label>
      <p aria-live="polite" className="mt-1 text-sm text-ink-3">
        {missing ? (
          <span className="font-semibold text-stop">{common("missing_code", { code: missing })}</span>
        ) : (
          t("find_hint")
        )}
      </p>
    </form>
  );
}
