import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ResetForm } from "@/auth/forms";
import { LinkButton } from "@/ui/button";
import { Narrow } from "@/ui/narrow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("reset.title"), referrer: "no-referrer" };
}

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  const t = await getTranslations("auth.reset");
  return (
    <Narrow>
      {typeof token === "string" && !error ? (
        <ResetForm token={token} />
      ) : (
        <>
          <h1 className="text-4xl">{t("expired_title")}</h1>
          <p className="mt-4 mb-6 text-ink-2">{t("expired")}</p>
          <LinkButton href="/forgot-password">{t("again")}</LinkButton>
        </>
      )}
    </Narrow>
  );
}
