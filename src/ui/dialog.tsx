"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef } from "react";
import { Icon } from "./icons";

const FIELDS = "input:not([type=hidden]), select, textarea";

export function Dialog({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  const t = useTranslations("common");
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (matchMedia("(pointer: fine)").matches) dialog.querySelector<HTMLElement>(FIELDS)?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className={`m-auto max-h-[92dvh] w-[calc(100vw-2rem)] overflow-y-auto rounded border border-ink bg-ground p-0 text-ink ${wide ? "max-w-3xl" : "max-w-xl"}`}
    >
      {open && (
        <>
          <div className="flex items-start justify-between gap-4 border-b border-rule px-5 py-4">
            <h2 className="text-2xl">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("close")}
              className="-m-1.5 rounded p-1.5 hover:bg-panel"
            >
              <Icon name="cross" />
            </button>
          </div>
          <div className="px-5 py-5">{children}</div>
        </>
      )}
    </dialog>
  );
}
