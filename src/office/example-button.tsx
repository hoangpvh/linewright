"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { addExample } from "@/app/w/[slug]/actions";
import { ActionButton } from "@/ui/action-button";

export function ExampleButton({ slug }: { slug: string }) {
  const t = useTranslations("office.overview");
  const router = useRouter();
  return (
    <ActionButton look="solid" action={() => addExample(slug)} onDone={() => router.refresh()}>
      {t("example")}
    </ActionButton>
  );
}
