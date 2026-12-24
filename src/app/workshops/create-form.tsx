"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { TimezoneField } from "@/office/timezone-field";
import { ActionForm, SubmitButton, TextField } from "@/ui/form";
import { createWorkshop } from "./actions";

export function CreateWorkshop() {
  const t = useTranslations("workshops");
  const router = useRouter();
  return (
    <ActionForm action={createWorkshop} onDone={(path) => router.push(path)} className="max-w-md">
      <TextField name="name" label={t("name")} hint={t("name_hint")} maxLength={60} />
      <TimezoneField />
      <SubmitButton busy={t("creating")} className="self-start">
        {t("create")}
      </SubmitButton>
    </ActionForm>
  );
}
