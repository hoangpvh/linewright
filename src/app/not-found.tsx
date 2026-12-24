import { getTranslations } from "next-intl/server";
import { LinkButton } from "@/ui/button";
import { Narrow } from "@/ui/narrow";

export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <Narrow>
      <h1 className="text-4xl">{t("missing_title")}</h1>
      <p className="mt-4 mb-6 text-ink-2">{t("missing_body")}</p>
      <LinkButton href="/workshops" look="line">
        {t("missing_home")}
      </LinkButton>
    </Narrow>
  );
}
