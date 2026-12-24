"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { authClient, useAuthRequest, useCredentialCheck } from "@/auth/client";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { ActionForm, SubmitButton, TextField } from "@/ui/form";
import { removeAccount, saveProfile } from "./actions";

export function ProfileForm({ name }: { name: string }) {
  const t = useTranslations("auth");
  const common = useTranslations("common");
  const router = useRouter();
  return (
    <ActionForm
      action={saveProfile}
      onDone={() => router.refresh()}
      done={common("saved")}
      className="max-w-md"
    >
      <TextField name="name" label={t("your_name")} defaultValue={name} maxLength={80} autoComplete="name" />
      <SubmitButton busy={common("saving")} className="self-start">
        {common("save")}
      </SubmitButton>
    </ActionForm>
  );
}

export function PasswordForm() {
  const t = useTranslations("account");
  const auth = useTranslations("auth");
  const errors = useTranslations("errors");
  const validation = useTranslations("validation");
  const request = useAuthRequest();
  const check = useCredentialCheck();
  return (
    <ActionForm
      className="max-w-md"
      resetOnDone
      done={t("password_done")}
      action={async (values) => {
        const invalid = check(values, { newPassword: true });
        if (!values.current)
          return {
            ok: false,
            message: errors("check_fields"),
            fields: { ...(invalid?.ok === false && invalid.fields), current: validation("required") },
          };
        if (invalid) return invalid;
        const answer = await authClient.changePassword({
          currentPassword: String(values.current),
          newPassword: String(values.password),
          revokeOtherSessions: true,
        });
        if (answer.error?.code === "INVALID_PASSWORD") {
          const message = errors("wrong_password");
          return { ok: false, message, fields: { current: message } };
        }
        return request(Promise.resolve(answer));
      }}
    >
      <TextField name="current" label={t("current")} type="password" autoComplete="current-password" />
      <TextField
        name="password"
        label={t("new")}
        type="password"
        autoComplete="new-password"
        hint={auth("password_hint")}
      />
      <SubmitButton className="self-start">{t("change_password")}</SubmitButton>
    </ActionForm>
  );
}

export function DeleteAccount() {
  const t = useTranslations("account");
  const auth = useTranslations("auth");
  const common = useTranslations("common");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="line" onClick={() => setOpen(true)}>
        {t("delete_button")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("delete")}>
        <p className="mb-5 text-ink-2">{t("delete_note")}</p>
        <ActionForm action={removeAccount} onDone={() => window.location.assign("/account-deleted")}>
          <TextField
            name="password"
            type="password"
            label={auth("password")}
            hint={t("delete_confirm")}
            autoComplete="current-password"
          />
          <div className="flex justify-end gap-2">
            <Button look="line" onClick={() => setOpen(false)}>
              {common("cancel")}
            </Button>
            <SubmitButton look="stop">{t("delete_button")}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}
