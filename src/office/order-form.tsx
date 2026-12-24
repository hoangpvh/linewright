"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { saveOrder } from "@/app/w/[slug]/orders/actions";
import { LinkButton } from "@/ui/button";
import { ActionForm, SelectField, SubmitButton, TextField } from "@/ui/form";

type Choice = { id: string; code: string; name: string };

export function OrderForm({
  slug,
  code,
  products,
  lines,
  initial,
}: {
  slug: string;
  code: string | null;
  products: Choice[];
  lines: Choice[];
  initial: { itemId: string; lineId: string; qty: number | ""; dueDate: string };
}) {
  const t = useTranslations("orders");
  const common = useTranslations("common");
  const router = useRouter();
  const option = (c: Choice) => (
    <option key={c.id} value={c.id}>
      {c.code} – {c.name}
    </option>
  );
  return (
    <ActionForm
      action={(values) => saveOrder(slug, code, values)}
      onDone={(saved) => router.push(`/w/${slug}/orders/${saved}`)}
      className="max-w-xl"
    >
      <SelectField name="itemId" label={common("product")} defaultValue={initial.itemId}>
        <option value="">{t("choose_product")}</option>
        {products.map(option)}
      </SelectField>
      <SelectField name="lineId" label={common("line")} defaultValue={initial.lineId}>
        <option value="">{t("choose_line")}</option>
        {lines.map(option)}
      </SelectField>
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          name="qty"
          label={t("qty")}
          hint={t("qty_hint")}
          type="number"
          min={1}
          max={5000}
          inputMode="numeric"
          defaultValue={initial.qty}
        />
        <TextField name="dueDate" label={t("due")} type="date" defaultValue={initial.dueDate} />
      </div>
      <div className="flex gap-2">
        <SubmitButton busy={common("saving")}>{code ? common("save") : t("create")}</SubmitButton>
        <LinkButton look="line" href={code ? `/w/${slug}/orders/${code}` : `/w/${slug}/orders`}>
          {common("cancel")}
        </LinkButton>
      </div>
    </ActionForm>
  );
}
