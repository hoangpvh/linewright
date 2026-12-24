import { getTranslations } from "next-intl/server";

export default async function OfficeLoading() {
  const t = await getTranslations("common");
  return (
    <div role="status" className="flex flex-col gap-6 motion-safe:animate-pulse">
      <span className="sr-only">{t("loading")}</span>
      <div className="h-10 w-72 rounded bg-rule" />
      <div className="h-64 rounded border border-rule bg-panel" />
      <div className="h-40 rounded border border-rule bg-panel" />
    </div>
  );
}
