import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SignUpForm } from "@/auth/forms";
import { currentUser } from "@/server/access";
import { Narrow } from "@/ui/narrow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth"))("sign_up.title") };
}

export default async function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  const { next } = await searchParams;
  const user = await currentUser();
  if (user && !user.isAnonymous) redirect("/workshops");
  return (
    <Narrow>
      <SignUpForm next={typeof next === "string" ? next : undefined} />
    </Narrow>
  );
}
