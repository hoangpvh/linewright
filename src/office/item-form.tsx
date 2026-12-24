"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { retireItem, storeItem } from "@/app/w/[slug]/items/actions";
import type { ItemKind } from "@/server/db/schema";
import type { ItemRow } from "@/server/services/listings";
import { ActionButton } from "@/ui/action-button";
import { Button } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/ui/form";

const KINDS: ItemKind[] = ["product", "subassembly", "material"];

export function ItemDialog({
  slug,
  item,
  kind: presetKind,
}: {
  slug: string;
  item?: ItemRow;
  kind?: ItemKind;
}) {
  const t = useTranslations("items");
  const common = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? presetKind ?? "product");
  return (
    <>
      <Button look={item ? "line" : "solid"} onClick={() => setOpen(true)}>
        {item ? t("edit") : t("new")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={item ? t("edit") : t("new")}>
        <ActionForm
          action={(values) => storeItem(slug, item?.id ?? null, { kind, ...values })}
          onDone={(code) => {
            setOpen(false);
            if (kind === "material" && !item) router.refresh();
            else if (code !== item?.code) router.push(`/w/${slug}/items/${code}`);
            else router.refresh();
          }}
        >
          {!item && (
            <SelectField
              name="kind"
              label={t("kind")}
              value={kind}
              onChange={(e) => setKind(e.target.value as ItemKind)}
            >
              {KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </SelectField>
          )}
          <TextField name="code" label={common("code")} code maxLength={32} defaultValue={item?.code} />
          <TextField name="name" label={common("name")} maxLength={80} defaultValue={item?.name} />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="unit"
              label={common("unit")}
              hint={t("unit_hint")}
              maxLength={12}
              defaultValue={item?.unit ?? t("unit_default")}
            />
            {kind === "material" ? (
              <TextField
                name="roundingStep"
                label={t("rounding")}
                hint={t("rounding_hint")}
                inputMode="decimal"
                defaultValue={item?.roundingStep ?? "1"}
              />
            ) : (
              kind === "product" && (
                <TextField
                  name="reworkLimit"
                  label={t("rework_limit")}
                  hint={t("rework_hint")}
                  type="number"
                  min={0}
                  max={20}
                  defaultValue={item?.reworkLimit ?? 3}
                />
              )
            )}
          </div>
          <div className="flex justify-end gap-2">
            <Button look="line" onClick={() => setOpen(false)}>
              {common("cancel")}
            </Button>
            <SubmitButton busy={common("saving")}>{item ? common("save") : t("create")}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}

export function ArchiveItem({ slug, item }: { slug: string; item: ItemRow }) {
  const t = useTranslations("items");
  const router = useRouter();
  return (
    <ActionButton
      action={() => retireItem(slug, item.id)}
      onDone={() => router.push(`/w/${slug}/items?kind=${item.kind}`)}
      confirm={{
        title: t("archive_title", { code: item.code }),
        body: t("archive_body"),
        button: t("archive"),
      }}
    >
      {t("archive")}
    </ActionButton>
  );
}
