"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useState } from "react";
import type { ActionResult } from "@/server/actions";
import { Button, type ButtonLook } from "@/ui/button";
import { Dialog } from "@/ui/dialog";
import { ActionForm, type FormValues, SubmitButton } from "@/ui/form";

/** A button that opens one short form, saves it and shows the result on the page behind it. */
export function EditDialog({
  button,
  title,
  look = "line",
  size,
  submit,
  action,
  children,
}: {
  button: ReactNode;
  title: ReactNode;
  look?: ButtonLook;
  size?: "sm" | "md";
  submit?: ReactNode;
  action: (values: FormValues) => Promise<ActionResult<unknown>>;
  children: ReactNode;
}) {
  const common = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look={look} size={size} onClick={() => setOpen(true)}>
        {button}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <ActionForm
          action={action}
          onDone={() => {
            setOpen(false);
            router.refresh();
          }}
        >
          {children}
          <div className="flex justify-end gap-2">
            <Button look="line" onClick={() => setOpen(false)}>
              {common("cancel")}
            </Button>
            <SubmitButton busy={common("saving")}>{submit ?? common("save")}</SubmitButton>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}
