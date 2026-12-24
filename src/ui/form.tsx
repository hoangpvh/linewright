"use client";

import { useTranslations } from "next-intl";
import {
  type ComponentProps,
  createContext,
  type FormEvent,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import type { ActionResult } from "@/server/actions";
import { Button, type ButtonLook } from "./button";
import { cx } from "./cx";
import { Notice } from "./status";

type FormState = { pending: boolean; fields: Record<string, string>; idPrefix: string };
const FormContext = createContext<FormState>({ pending: false, fields: {}, idPrefix: "" });

export type FormValues = Record<string, FormDataEntryValue | FormDataEntryValue[]>;

function valuesOf(form: HTMLFormElement): FormValues {
  const data = new FormData(form);
  return Object.fromEntries(
    [...new Set(data.keys())].map((key) => {
      const all = data.getAll(key);
      return [key, key.endsWith("[]") ? all : all[0]!];
    }),
  );
}

/** Submits without a page load and keeps what was typed when the server refuses. */
export function ActionForm<T>({
  action,
  onDone,
  done,
  className,
  children,
  resetOnDone,
  ...rest
}: {
  action: (values: FormValues) => Promise<ActionResult<T>>;
  onDone?: (data: T) => void;
  /** Shown after success, for forms that stay on the page. */
  done?: ReactNode;
  resetOnDone?: boolean;
  children: ReactNode;
} & Omit<ComponentProps<"form">, "action" | "onSubmit">) {
  const t = useTranslations("common");
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [succeeded, setSucceeded] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const idPrefix = useId();

  useEffect(() => {
    if (!failure) return;
    const find = (selector: string) => formRef.current?.querySelector<HTMLElement>(selector);
    (find('[aria-invalid="true"]') ?? find("[data-form-error]"))?.focus();
  }, [failure]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setSucceeded(false);
    startTransition(async () => {
      const result = await action(valuesOf(form)).catch(() => null);
      if (!result) {
        setFailure({ message: t("network_error"), fields: {} });
        return;
      }
      if (!result.ok) {
        setFailure(result);
        return;
      }
      setFailure(null);
      setSucceeded(true);
      if (resetOnDone) form.reset();
      onDone?.(result.data);
    });
  };

  return (
    <FormContext value={{ pending, fields: failure?.fields ?? {}, idPrefix }}>
      <form
        ref={formRef}
        noValidate
        onSubmit={submit}
        onChange={() => setSucceeded(false)}
        aria-busy={pending}
        className={cx("flex flex-col gap-5", className)}
        {...rest}
      >
        {failure?.message && (
          <div tabIndex={-1} data-form-error className="outline-none">
            <Notice tone="stop" role="alert">
              <p className="text-ink">{failure.message}</p>
            </Notice>
          </div>
        )}
        {children}
        {done && (
          <div aria-live="polite" className="empty:hidden">
            {succeeded && <Notice tone="pass">{done}</Notice>}
          </div>
        )}
      </form>
    </FormContext>
  );
}

export function SubmitButton({
  children,
  busy,
  look,
  className,
  disabled,
}: {
  children: ReactNode;
  busy?: ReactNode;
  look?: ButtonLook;
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useContext(FormContext);
  return (
    <Button type="submit" look={look} className={className} disabled={pending || disabled}>
      {pending ? (busy ?? children) : children}
    </Button>
  );
}

type FieldFrameProps = { name: string; label: ReactNode; hint?: ReactNode; className?: string };

function useField(name: string, hint: ReactNode) {
  const { fields, idPrefix } = useContext(FormContext);
  const error = fields[name];
  const id = `${idPrefix}${name}`;
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return {
    id,
    error,
    control: { id, name, "aria-invalid": Boolean(error), "aria-describedby": described || undefined },
  };
}

function Frame({
  id,
  label,
  hint,
  error,
  className,
  children,
}: Omit<FieldFrameProps, "name"> & { id: string; error?: string; children: ReactNode }) {
  return (
    <div className={cx("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink-3">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-semibold text-stop">
          {error}
        </p>
      )}
    </div>
  );
}

export function TextField({
  name,
  label,
  hint,
  className,
  code,
  ...input
}: FieldFrameProps & { code?: boolean } & Omit<ComponentProps<"input">, "name">) {
  const { id, error, control } = useField(name, hint);
  return (
    <Frame {...{ id, label, hint, error, className }}>
      <input
        className={cx("control", code && "font-code uppercase placeholder:normal-case")}
        autoComplete="off"
        {...input}
        {...control}
      />
    </Frame>
  );
}

export function TextArea({
  name,
  label,
  hint,
  className,
  ...input
}: FieldFrameProps & Omit<ComponentProps<"textarea">, "name">) {
  const { id, error, control } = useField(name, hint);
  return (
    <Frame {...{ id, label, hint, error, className }}>
      <textarea className="control" rows={3} {...input} {...control} />
    </Frame>
  );
}

export function SelectField({
  name,
  label,
  hint,
  className,
  children,
  ...select
}: FieldFrameProps & Omit<ComponentProps<"select">, "name">) {
  const { id, error, control } = useField(name, hint);
  return (
    <Frame {...{ id, label, hint, error, className }}>
      <select className="control" {...select} {...control}>
        {children}
      </select>
    </Frame>
  );
}

export function CheckField({
  name,
  label,
  hint,
  ...input
}: FieldFrameProps & Omit<ComponentProps<"input">, "name">) {
  const { id, control } = useField(name, hint);
  return (
    <div className="flex gap-3">
      <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-ink" {...input} {...control} />
      <div>
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        {hint && (
          <p id={`${id}-hint`} className="text-sm text-ink-3">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}
