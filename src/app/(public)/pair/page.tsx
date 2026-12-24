import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ClientMessages } from "@/i18n/client-messages";
import { Narrow } from "@/ui/narrow";
import { PairForm } from "./form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pair"))("title") };
}

export default async function PairPage() {
  const t = await getTranslations("pair");
  return (
    <Narrow>
      <h1 className="text-4xl">{t("title")}</h1>
      <p className="mt-3 text-ink-2">{t("note")}</p>
      <ClientMessages of={["common", "pair"]}>
        <PairForm />
      </ClientMessages>
      <p className="mt-6 text-sm text-ink-2">{t("where")}</p>
    </Narrow>
  );
}
