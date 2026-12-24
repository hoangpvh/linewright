import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { currentUser } from "@/server/access";
import { clientIp, withinLimit } from "@/server/rate-limit";
import { readInvite } from "@/server/services/people";
import { LinkButton } from "@/ui/button";
import { Narrow } from "@/ui/narrow";
import { Notice } from "@/ui/status";
import { AcceptInvite } from "./accept";

export const metadata: Metadata = { referrer: "no-referrer", robots: { index: false } };

export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const t = await getTranslations("auth");
  const roles = await getTranslations("common.roles");
  const errors = await getTranslations("errors");
  if (!(await withinLimit("invite", clientIp(await headers())))) {
    return (
      <Narrow>
        <Notice tone="stop">{errors("too_many_requests")}</Notice>
      </Narrow>
    );
  }
  const invite = await readInvite(decodeURIComponent(token));
  if (!invite) {
    return (
      <Narrow>
        <h1 className="text-4xl">{t("invite.gone_title")}</h1>
        <p className="mt-4 text-ink-2">{t("invite.gone")}</p>
      </Narrow>
    );
  }
  const user = await currentUser();
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <Narrow>
      <h1 className="text-4xl">{t("invite.title", { workspace: invite.workspace })}</h1>
      <p className="mt-4 text-ink-2">{t("invite.body", { name: invite.name, role: roles(invite.role) })}</p>
      {user && !user.isAnonymous ? (
        <>
          <p className="mt-2 mb-6 text-ink-2">{t("invite.as", { email: user.email })}</p>
          <AcceptInvite token={decodeURIComponent(token)} />
        </>
      ) : (
        <>
          <p className="mt-2 mb-6 text-ink-2">{user ? t("invite.demo_user") : t("invite.need_account")}</p>
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/sign-up?next=${next}`}>{t("sign_up.button")}</LinkButton>
            <LinkButton href={`/sign-in?next=${next}`} look="line">
              {t("sign_in.button")}
            </LinkButton>
          </div>
        </>
      )}
    </Narrow>
  );
}
