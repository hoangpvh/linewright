"use client";

import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { useTranslations } from "next-intl";
import type { ActionResult } from "@/server/actions";

export const authClient = createAuthClient({
  plugins: [inferAdditionalFields({ user: { locale: { type: "string", required: false } } })],
});

type Answer = { error: { code?: string; status: number } | null };

/** Gives answers of the sign-in service the same shape as our own actions. */
export function useAuthRequest() {
  const t = useTranslations("auth.errors");
  return async (request: Promise<Answer>): Promise<ActionResult> => {
    const { error } = await request;
    if (!error) return { ok: true, data: undefined };
    const known = error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" ? "USER_ALREADY_EXISTS" : error.code;
    const key = error.status === 429 ? "too_many" : known && t.has(known as never) ? known : "other";
    return { ok: false, message: t(key as "other"), fields: {} };
  };
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Checks the fields that the sign-in service would only refuse in English. */
export function useCredentialCheck() {
  const t = useTranslations("validation");
  const errors = useTranslations("errors");
  return (values: Record<string, unknown>, rules: { newPassword?: boolean } = {}): ActionResult | null => {
    const fields: Record<string, string> = {};
    const { email, password, name } = values as Record<string, string | undefined>;
    if (name !== undefined && !name.trim()) fields.name = t("required");
    if (email !== undefined && !EMAIL.test(email.trim()))
      fields.email = t(email.trim() ? "email" : "required");
    if (password !== undefined && !password) fields.password = t("required");
    if (rules.newPassword && password) {
      if (password.length < 10) fields.password = t("password_short");
      if (password.length > 128) fields.password = t("password_long");
    }
    return Object.keys(fields).length ? { ok: false, message: errors("check_fields"), fields } : null;
  };
}
