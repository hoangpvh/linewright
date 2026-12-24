import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LanguageSwitch } from "@/i18n/language-switch";
import { requireUser } from "@/server/access";
import { buttonClass, LinkButton } from "@/ui/button";
import { Facts, PageHead, Panel } from "@/ui/layout";
import { DeleteAccount, PasswordForm, ProfileForm } from "./forms";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("account"))("title") };
}

export default async function AccountPage() {
  const user = await requireUser();
  const t = await getTranslations("account");
  const auth = await getTranslations("auth");
  if (user.isAnonymous) {
    return (
      <>
        <PageHead title={t("demo_title")} note={t("demo_body")} />
        <LinkButton href="/sign-up" className="self-start">
          {auth("sign_up.button")}
        </LinkButton>
      </>
    );
  }
  return (
    <>
      <PageHead title={t("title")} />
      <Panel title={t("profile")}>
        <div className="flex flex-col gap-6">
          <Facts items={[[t("email"), user.email]]} />
          <LanguageSwitch full />
          <ProfileForm name={user.name} />
        </div>
      </Panel>
      <Panel title={t("password")}>
        <PasswordForm />
      </Panel>
      <Panel title={t("export")} note={t("export_note")}>
        <a href="/account/export" className={buttonClass("line")} download>
          {t("export_button")}
        </a>
      </Panel>
      <Panel title={t("delete")} note={t("delete_note")}>
        <DeleteAccount />
      </Panel>
    </>
  );
}
