import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { safeNext } from "@/auth/next";
import { currentUser } from "@/server/access";
import { LinkButton } from "@/ui/button";
import { Narrow } from "@/ui/narrow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("verified.title") };
}

/** Where confirmation links lead. The link itself already signed the person in, unless it was too old. */
export default async function VerifiedPage({ searchParams }: PageProps<"/verified">) {
  const { next, error } = await searchParams;
  const target = safeNext(typeof next === "string" ? next : undefined);
  const user = await currentUser();
  if (user && !error) redirect(target);
  const t = await getTranslations("auth.verified");
  return (
    <Narrow>
      <h1 className="text-4xl">{t("title")}</h1>
      <p className="mt-4 mb-6 text-ink-2">{t("body")}</p>
      <LinkButton href={`/sign-in?next=${encodeURIComponent(target)}`}>{t("button")}</LinkButton>
    </Narrow>
  );
}
