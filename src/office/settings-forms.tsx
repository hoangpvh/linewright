"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { removeWorkshop, storeWorkshop } from "@/app/w/[slug]/settings/actions";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { ActionForm, SubmitButton, TextField } from "@/ui/form";
import { TimezoneField } from "./timezone-field";

export function WorkshopForm({ slug, name, timezone }: { slug: string; name: string; timezone: string }) {
  const t = useTranslations("workshops");
  const common = useTranslations("common");
  const router = useRouter();
  return (
    <ActionForm
      action={(values) => storeWorkshop(slug, values)}
      onDone={() => router.refresh()}
      done={common("saved")}
      className="max-w-md"
    >
      <TextField name="name" label={t("name")} maxLength={60} defaultValue={name} />
      <TimezoneField initial={timezone} />
      <SubmitButton busy={common("saving")} className="self-start">
        {common("save")}
      </SubmitButton>
    </ActionForm>
  );
}

export function DeleteWorkshop({ slug, name }: { slug: string; name: string }) {
  const t = useTranslations("settings");
  const common = useTranslations("common");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="line" onClick={() => setOpen(true)}>
        {t("delete_button")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("delete")}>
        <p className="mb-5 text-ink-2">{t("delete_note")}</p>
        <ActionForm
          action={(values) => removeWorkshop(slug, values)}
          onDone={() => window.location.assign("/workshops")}
        >
          <TextField name="name" label={t("delete_confirm", { name })} />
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
