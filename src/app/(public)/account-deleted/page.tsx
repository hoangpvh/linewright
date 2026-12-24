import { getTranslations } from "next-intl/server";
import { LinkButton } from "@/ui/button";
import { Narrow } from "@/ui/narrow";

export default async function AccountDeletedPage() {
  const t = await getTranslations("account");
  const nav = await getTranslations("public");
  return (
    <Narrow>
      <h1 className="text-4xl">{t("deleted_title")}</h1>
      <p className="mt-4 mb-6 text-ink-2">{t("deleted")}</p>
      <LinkButton href="/" look="line">
        {nav("home")}
      </LinkButton>
    </Narrow>
  );
}
