import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { env } from "@/server/env";
import { LegalPage } from "@/ui/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("legal"))("privacy.title") };
}

export default function PrivacyPage() {
  return (
    <LegalPage
      page="privacy"
      sections={{
        s1: ["a", "b", "c", ...(env().SENTRY_DSN ? ["d"] : [])],
        s2: ["a"],
        s3: ["a"],
        s4: ["a"],
        s5: ["a"],
        s6: ["a"],
        s7: ["a"],
      }}
    />
  );
}
