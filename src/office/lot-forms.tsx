"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { block, registerLot, unblock } from "@/app/w/[slug]/lots/actions";
import { ActionButton } from "@/ui/action-button";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/ui/form";

type Material = { id: string; code: string; name: string; unit: string };

export function RegisterLot({ slug, materials }: { slug: string; materials: Material[] }) {
  const t = useTranslations("lots");
  const common = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [itemId, setItemId] = useState("");
  const unit = materials.find((m) => m.id === itemId)?.unit;
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("new")}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("new")}>
        <ActionForm
          action={(values) => registerLot(slug, values)}
          onDone={(code) => router.push(`/w/${slug}/lots/${code}`)}
        >
          <SelectField
            name="itemId"
            label={common("material")}
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
          >
            <option value="">{t("choose")}</option>
            {materials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} – {m.name}
              </option>
            ))}
          </SelectField>
          <TextField name="code" label={common("lot")} hint={t("code_hint")} code maxLength={32} />
          <TextField name="supplier" label={`${t("supplier")} (${common("optional")})`} maxLength={80} />
          <TextField
            name="qtyReceived"
            label={unit ? `${common("quantity")} (${unit})` : common("quantity")}
            inputMode="decimal"
          />
          <div className="flex justify-end gap-2">
            <Button look="line" onClick={() => setOpen(false)}>
              {common("cancel")}
            </Button>
            <SubmitButton busy={common("saving")}>{t("create")}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function BlockLot({ slug, code }: { slug: string; code: string }) {
  const t = useTranslations("lots");
  const common = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="stop" onClick={() => setOpen(true)}>
        {t("block")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("block_title", { code })}>
        <p className="mb-5 text-ink-2">{t("block_body")}</p>
        <ActionForm
          action={(values) => block(slug, { ...values, code })}
          onDone={() => {
            setOpen(false);
            router.refresh();
          }}
        >
          <TextField name="reason" label={t("reason")} hint={t("reason_hint")} maxLength={120} />
          <div className="flex justify-end gap-2">
            <Button look="line" onClick={() => setOpen(false)}>
              {common("cancel")}
            </Button>
            <SubmitButton look="stop">{t("block")}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function UnblockLot({ slug, code }: { slug: string; code: string }) {
  const t = useTranslations("lots");
  const router = useRouter();
  return (
    <ActionButton
      action={() => unblock(slug, code)}
      onDone={() => router.refresh()}
      confirm={{ title: t("unblock_title", { code }), body: t("unblock_body"), button: t("unblock") }}
    >
      {t("unblock")}
    </ActionButton>
  );
}
