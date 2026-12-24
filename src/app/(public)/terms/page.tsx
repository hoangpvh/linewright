import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalPage } from "@/ui/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("legal"))("terms.title") };
}

export default function TermsPage() {
  return (
    <LegalPage page="terms" sections={{ s1: ["a"], s2: ["a"], s3: ["a"], s4: ["a"], s5: ["a"], s6: ["a"] }} />
  );
}
