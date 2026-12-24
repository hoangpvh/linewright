"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/ui/button";
import { ActionForm, SubmitButton, TextField } from "@/ui/form";
import { Notice } from "@/ui/status";
import { authClient, useAuthRequest, useCredentialCheck } from "./client";
import { safeNext } from "./next";

const VERIFIED = (next: string) => `/verified?next=${encodeURIComponent(next)}`;

function CheckMail({ email, next, onOther }: { email: string; next: string; onOther: () => void }) {
  const t = useTranslations("auth.check_mail");
  const request = useAuthRequest();
  const [again, setAgain] = useState<"idle" | "busy" | "sent" | string>("idle");
  const resend = async () => {
    setAgain("busy");
    const result = await request(authClient.sendVerificationEmail({ email, callbackURL: VERIFIED(next) }));
    setAgain(result.ok ? "sent" : result.message);
  };
  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-4xl">{t("title")}</h1>
      <p className="text-ink-2">{t("body", { email })}</p>
      <div aria-live="polite">
        {again === "sent" && <Notice tone="pass">{t("sent")}</Notice>}
        {!["idle", "busy", "sent"].includes(again) && <Notice tone="stop">{again}</Notice>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button look="line" onClick={resend} disabled={again === "busy"}>
          {t("again")}
        </Button>
        <Button look="bare" onClick={onOther}>
          {t("other")}
        </Button>
      </div>
    </div>
  );
}

export function SignInForm({ next: rawNext }: { next?: string }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const request = useAuthRequest();
  const check = useCredentialCheck();
  const next = safeNext(rawNext);
  const [unverified, setUnverified] = useState<string | null>(null);
  if (unverified) return <CheckMail email={unverified} next={next} onOther={() => setUnverified(null)} />;
  return (
    <>
      <h1 className="text-4xl">{t("sign_in.title")}</h1>
      <ActionForm
        className="mt-6"
        action={async (values) => {
          const invalid = check(values);
          if (invalid) return invalid;
          const email = String(values.email).trim();
          const answer = await authClient.signIn.email({
            email,
            password: String(values.password),
            callbackURL: VERIFIED(next),
          });
          if (answer.error?.code === "EMAIL_NOT_VERIFIED") {
            const sent = await request(
              authClient.sendVerificationEmail({ email, callbackURL: VERIFIED(next) }),
            );
            if (sent.ok) setUnverified(email);
            return sent;
          }
          const result = await request(Promise.resolve(answer));
          if (result.ok) {
            router.replace(next);
            router.refresh();
          }
          return result;
        }}
      >
        <TextField name="email" label={t("email")} type="email" autoComplete="email" inputMode="email" />
        <TextField name="password" label={t("password")} type="password" autoComplete="current-password" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SubmitButton busy={t("sign_in.busy")}>{t("sign_in.button")}</SubmitButton>
          <Link href="/forgot-password" className="text-sm underline">
            {t("sign_in.forgot")}
          </Link>
        </div>
      </ActionForm>
      <p className="mt-8 border-t border-rule pt-5 text-ink-2">
        {t("sign_in.no_account")}{" "}
        <Link href={`/sign-up?next=${encodeURIComponent(next)}`} className="font-semibold text-ink underline">
          {t("sign_in.create")}
        </Link>
      </p>
    </>
  );
}

export function SignUpForm({ next: rawNext, email: knownEmail }: { next?: string; email?: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const request = useAuthRequest();
  const check = useCredentialCheck();
  const next = safeNext(rawNext);
  const [sentTo, setSentTo] = useState<string | null>(null);
  if (sentTo) return <CheckMail email={sentTo} next={next} onOther={() => setSentTo(null)} />;
  return (
    <>
      <h1 className="text-4xl">{t("sign_up.title")}</h1>
      <ActionForm
        className="mt-6"
        action={async (values) => {
          const invalid = check(values, { newPassword: true });
          if (invalid) return invalid;
          const email = String(values.email).trim();
          const result = await request(
            authClient.signUp.email({
              email,
              name: String(values.name).trim().slice(0, 80),
              password: String(values.password),
              locale,
              callbackURL: VERIFIED(next),
            }),
          );
          if (result.ok) setSentTo(email);
          return result;
        }}
      >
        <TextField name="name" label={t("your_name")} autoComplete="name" maxLength={80} />
        <TextField
          name="email"
          label={t("email")}
          type="email"
          autoComplete="email"
          inputMode="email"
          defaultValue={knownEmail}
        />
        <TextField
          name="password"
          label={t("password")}
          type="password"
          autoComplete="new-password"
          hint={t("password_hint")}
        />
        <p className="text-sm text-ink-2">
          {t.rich("sign_up.agree", {
            terms: (chunks) => (
              <Link href="/terms" className="underline">
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link href="/privacy" className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
        <SubmitButton busy={t("sign_up.busy")} className="self-start">
          {t("sign_up.button")}
        </SubmitButton>
      </ActionForm>
      <p className="mt-8 border-t border-rule pt-5 text-ink-2">
        {t("sign_up.have_account")}{" "}
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className="font-semibold text-ink underline">
          {t("sign_in.button")}
        </Link>
      </p>
    </>
  );
}

export function ForgotForm() {
  const t = useTranslations("auth.forgot");
  const labels = useTranslations("auth");
  const request = useAuthRequest();
  const check = useCredentialCheck();
  const [sentTo, setSentTo] = useState<string | null>(null);
  if (sentTo) {
    return (
      <>
        <h1 className="text-4xl">{t("sent_title")}</h1>
        <p className="mt-4 text-ink-2">{t("sent", { email: sentTo })}</p>
      </>
    );
  }
  return (
    <>
      <h1 className="text-4xl">{t("title")}</h1>
      <p className="mt-2 text-ink-2">{t("note")}</p>
      <ActionForm
        className="mt-6"
        action={async (values) => {
          const invalid = check(values);
          if (invalid) return invalid;
          const email = String(values.email).trim();
          const result = await request(
            authClient.requestPasswordReset({ email, redirectTo: "/reset-password" }),
          );
          if (result.ok) setSentTo(email);
          return result;
        }}
      >
        <TextField name="email" label={labels("email")} type="email" autoComplete="email" inputMode="email" />
        <SubmitButton busy={t("busy")} className="self-start">
          {t("button")}
        </SubmitButton>
      </ActionForm>
    </>
  );
}

export function ResetForm({ token }: { token: string }) {
  const t = useTranslations("auth.reset");
  const labels = useTranslations("auth");
  const request = useAuthRequest();
  const check = useCredentialCheck();
  const [done, setDone] = useState(false);
  if (done) {
    return (
      <>
        <h1 className="text-4xl">{t("done_title")}</h1>
        <p className="mt-4 text-ink-2">{t("done")}</p>
        <Link href="/sign-in" className="mt-6 inline-block font-semibold underline">
          {labels("sign_in.button")}
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="text-4xl">{t("title")}</h1>
      <ActionForm
        className="mt-6"
        action={async (values) => {
          const invalid = check(values, { newPassword: true });
          if (invalid) return invalid;
          const result = await request(
            authClient.resetPassword({ newPassword: String(values.password), token }),
          );
          if (result.ok) setDone(true);
          return result;
        }}
      >
        <TextField
          name="password"
          label={t("new")}
          type="password"
          autoComplete="new-password"
          hint={labels("password_hint")}
        />
        <SubmitButton busy={t("busy")} className="self-start">
          {t("button")}
        </SubmitButton>
      </ActionForm>
    </>
  );
}
