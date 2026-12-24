"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { browserTimeZone, currentZoneName } from "@/domain/time-zone";
import { SelectField } from "@/ui/form";

const ZONES = Intl.supportedValuesOf("timeZone").map(currentZoneName);

export function TimezoneField({ initial }: { initial?: string }) {
  const t = useTranslations("workshops");
  const [zone, setZone] = useState(initial ?? "Asia/Ho_Chi_Minh");
  useEffect(() => {
    if (!initial) setZone(browserTimeZone());
  }, [initial]);
  const known = ZONES.includes(zone) ? ZONES : [zone, ...ZONES];
  return (
    <SelectField
      name="timezone"
      label={t("timezone")}
      hint={t("timezone_hint")}
      value={zone}
      onChange={(e) => setZone(e.target.value)}
    >
      {known.map((name) => (
        <option key={name} value={name}>
          {name.replaceAll("_", " ")}
        </option>
      ))}
    </SelectField>
  );
}
