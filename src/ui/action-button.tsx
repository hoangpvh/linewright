"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useState, useTransition } from "react";
import type { ActionResult } from "@/server/actions";
import { Button, type ButtonLook } from "./button";
import { Dialog } from "./dialog";
import { Notice } from "./status";

/** A button that runs one server action. With `confirm` it first explains what will happen. */
export function ActionButton<T>({
  action,
  onDone,
  children,
  confirm,
  look = "line",
  size,
}: {
  action: () => Promise<ActionResult<T>>;
  onDone?: (data: T) => void;
  children: ReactNode;
  confirm?: { title: ReactNode; body: ReactNode; button: ReactNode };
  look?: ButtonLook;
  size?: "sm" | "md";
}) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = () =>
    startTransition(async () => {
      setFailure(null);
      const result = await action().catch(() => null);
      if (!result?.ok) {
        setFailure(result?.message ?? t("network_error"));
        setOpen(true);
        return;
      }
      setOpen(false);
      onDone?.(result.data);
    });

  return (
    <>
      <Button look={look} size={size} disabled={pending} onClick={confirm ? () => setOpen(true) : run}>
        {children}
      </Button>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
          setFailure(null);
        }}
        title={confirm?.title ?? t("not_done")}
      >
        <div className="flex flex-col gap-5">
          {failure && (
            <Notice tone="stop" role="alert">
              <p className="text-ink">{failure}</p>
            </Notice>
          )}
          {confirm && !failure && <div className="text-ink-2">{confirm.body}</div>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button look="line" onClick={() => setOpen(false)}>
              {failure ? t("close") : t("cancel")}
            </Button>
            {confirm && !failure && (
              <Button look={look === "stop" ? "stop" : "solid"} onClick={run} disabled={pending}>
                {confirm.button}
              </Button>
            )}
          </div>
        </div>
      </Dialog>
    </>
  );
}
