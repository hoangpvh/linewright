"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { reportError } from "@/monitoring/report";
import { Button } from "./button";
import { Narrow } from "./narrow";

export function Failure({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const t = useTranslations("common");
  useEffect(() => reportError(error), [error]);
  return (
    <Narrow>
      <h1 className="text-4xl">{t("error_title")}</h1>
      <p className="mt-4 mb-6 text-ink-2">{t("error_body")}</p>
      <Button onClick={retry}>{t("error_retry")}</Button>
    </Narrow>
  );
}
