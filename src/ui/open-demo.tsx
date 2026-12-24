"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { openDemo } from "@/app/(public)/demo-actions";
import { browserTimeZone } from "@/domain/time-zone";
import { Button } from "./button";
import { Notice } from "./status";

export function OpenDemo({ note }: { note?: boolean }) {
  const t = useTranslations("landing");
  const common = useTranslations("common");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);
  return (
    <div className="flex flex-col items-start gap-3">
      <Button
        disabled={pending}
        className="min-h-13 px-6 text-lg"
        onClick={() =>
          startTransition(async () => {
            setFailure(null);
            const result = await openDemo(browserTimeZone()).catch(() => null);
            if (result?.ok) router.push(result.data);
            else setFailure(result?.message ?? common("network_error"));
          })
        }
      >
        {pending ? t("demo_busy") : t("demo")}
      </Button>
      {note && <p className="text-sm text-ink-2">{t("demo_note")}</p>}
      {failure && (
        <Notice tone="stop" role="alert">
          {failure}
        </Notice>
      )}
    </div>
  );
}
