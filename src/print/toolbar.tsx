"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button, LinkButton } from "@/ui/button";
import { Icon } from "@/ui/icons";
import { PageHead } from "@/ui/layout";

export function PrintHead({ title, note, back }: { title: ReactNode; note?: ReactNode; back: string }) {
  const t = useTranslations("print");
  return (
    <div className="print:hidden">
      <PageHead title={title} note={note ?? t("page_note")}>
        <LinkButton look="line" href={back}>
          {t("back")}
        </LinkButton>
        <Button onClick={() => window.print()}>
          <Icon name="print" size={18} />
          {t("button")}
        </Button>
      </PageHead>
    </div>
  );
}
