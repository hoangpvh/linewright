"use client";

import { useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";
import { invitePerson, storePerson } from "@/app/w/[slug]/people/actions";
import type { Role } from "@/server/db/schema";
import type { Person } from "@/server/services/people";
import { Button } from "@/ui/button";
import { CopyButton } from "@/ui/copy-button";
import { Dialog } from "@/ui/dialog";
import { CheckField, SelectField, TextField } from "@/ui/form";
import { Notice } from "@/ui/status";
import { EditDialog } from "./edit-dialog";

const ROLES: Role[] = ["operator", "line_leader", "planner", "admin"];

export function PersonDialog({ slug, person }: { slug: string; person?: Person }) {
  const t = useTranslations("people");
  const common = useTranslations("common");
  const [role, setRole] = useState<Role>(person?.role ?? "operator");
  return (
    <EditDialog
      button={person ? common("edit") : t("new")}
      title={person ? t("edit", { name: person.name }) : t("new")}
      look={person ? "bare" : "solid"}
      size={person ? "sm" : "md"}
      action={(values) =>
        storePerson(slug, person?.id ?? null, person ? values : { ...values, active: "on" })
      }
    >
      <TextField name="name" label={common("name")} maxLength={80} defaultValue={person?.name} />
      <SelectField
        name="role"
        label={t("role")}
        hint={t(`roles.${role}`)}
        value={role}
        onChange={(e) => setRole(e.target.value as Role)}
      >
        {ROLES.map((r) => (
          <option key={r} value={r}>
            {common(`roles.${r}`)}
          </option>
        ))}
      </SelectField>
      <TextField
        name="badgeCode"
        label={t("badge")}
        hint={t("badge_hint")}
        code
        maxLength={32}
        defaultValue={person?.badgeCode}
      />
      {person && (
        <CheckField
          name="active"
          label={t("active")}
          hint={t("active_hint")}
          defaultChecked={person.active}
        />
      )}
    </EditDialog>
  );
}

export function InviteButton({ slug, person }: { slug: string; person: Person }) {
  const t = useTranslations("people");
  const common = useTranslations("common");
  const id = useId();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const create = () => {
    setOpen(true);
    setLink(null);
    setFailure(null);
    startTransition(async () => {
      const result = await invitePerson(slug, person.id).catch(() => null);
      if (result?.ok) setLink(result.data);
      else setFailure(result?.message ?? common("network_error"));
    });
  };
  return (
    <>
      <Button size="sm" look="line" onClick={create}>
        {person.invited ? t("invite_again") : t("invite")}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("invite_title", { name: person.name })}>
        {pending && <p role="status">{common("loading")}</p>}
        {failure && (
          <Notice tone="stop" role="alert">
            <p className="text-ink">{failure}</p>
          </Notice>
        )}
        {link && (
          <div className="flex flex-col gap-4">
            <p className="text-ink-2">{t("invite_body", { role: common(`roles.${person.role}`) })}</p>
            <div>
              <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
                {t("invite_link")}
              </label>
              <textarea
                id={id}
                readOnly
                rows={3}
                value={link}
                className="control font-code text-sm"
                onFocus={(e) => e.currentTarget.select()}
              />
            </div>
            <div className="flex justify-end">
              <CopyButton text={link} />
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
