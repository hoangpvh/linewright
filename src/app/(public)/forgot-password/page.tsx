import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ForgotForm } from "@/auth/forms";
import { Narrow } from "@/ui/narrow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("forgot.title") };
}

export default function ForgotPasswordPage() {
  return (
    <Narrow>
      <ForgotForm />
    </Narrow>
  );
}
