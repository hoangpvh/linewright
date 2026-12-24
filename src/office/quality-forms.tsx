"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { backToLine, reportDefect, scrap, settleScan } from "@/app/w/[slug]/quality-actions";
import type { RepairRow } from "@/server/services/listings";
import type { DefectCodeRow } from "@/server/services/master";
import { ActionButton } from "@/ui/action-button";
import { ActionForm, SelectField, SubmitButton, TextArea, TextField } from "@/ui/form";
import { EditDialog } from "./edit-dialog";

export function ReturnToLine({ slug, unit }: { slug: string; unit: RepairRow }) {
  const t = useTranslations("repair");
  const router = useRouter();
  const allowed = unit.steps.filter((step) => step.seq <= unit.failedSeq);
  return (
    <ActionForm
      action={(values) => backToLine(slug, { ...values, serial: unit.serial })}
      onDone={() => router.refresh()}
    >
      <SelectField name="returnSeq" label={t("back_to")} defaultValue={unit.failedSeq}>
        {allowed.map((step) => (
          <option key={step.seq} value={step.seq}>
            {step.name}
          </option>
        ))}
      </SelectField>
      <TextField name="cause" label={t("cause")} hint={t("cause_hint")} maxLength={200} />
      <SubmitButton className="self-start">{t("back")}</SubmitButton>
    </ActionForm>
  );
}

export function ScrapUnit({ slug, serial }: { slug: string; serial: string }) {
  const t = useTranslations("repair");
  return (
    <EditDialog
      button={t("scrap")}
      title={t("scrap_title", { serial })}
      submit={t("scrap")}
      action={(values) => scrap(slug, { ...values, serial })}
    >
      <p className="text-ink-2">{t("scrap_body")}</p>
      <TextField name="cause" label={t("scrap_reason")} maxLength={200} />
    </EditDialog>
  );
}

export function SendToRepair({
  slug,
  serial,
  defects,
}: {
  slug: string;
  serial: string;
  defects: DefectCodeRow[];
}) {
  const t = useTranslations("trace.unit");
  const common = useTranslations("common");
  return (
    <EditDialog
      button={t("to_repair")}
      title={t("to_repair_title", { serial })}
      submit={t("to_repair")}
      action={(values) => reportDefect(slug, { ...values, serial })}
    >
      <SelectField name="defectCodeId" label={t("defect")} defaultValue="">
        <option value="">{t("choose_defect")}</option>
        {defects.map((defect) => (
          <option key={defect.id} value={defect.id}>
            {defect.code} – {defect.name}
          </option>
        ))}
      </SelectField>
      <TextArea name="note" label={`${t("note")} (${common("optional")})`} maxLength={200} />
    </EditDialog>
  );
}

export function SettleScan({ slug, id, held }: { slug: string; id: string; held: boolean }) {
  const t = useTranslations("attention");
  const router = useRouter();
  return (
    <ActionButton
      size="sm"
      action={() => settleScan(slug, id)}
      onDone={() => router.refresh()}
      confirm={
        held ? { title: t("dismiss_title"), body: t("dismiss_body"), button: t("dismiss") } : undefined
      }
    >
      {held ? t("dismiss") : t("handled")}
    </ActionButton>
  );
}
