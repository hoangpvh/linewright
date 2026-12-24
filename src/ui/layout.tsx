import type { ReactNode } from "react";
import { cx } from "./cx";

export function PageHead({
  title,
  note,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-4xl">{title}</h1>
        {note && <p className="mt-1.5 max-w-[70ch] text-ink-2">{note}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Panel({
  title,
  note,
  actions,
  children,
  flush,
  className,
  id,
}: {
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  flush?: boolean;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cx("min-w-0 rounded border border-rule bg-panel", className)}>
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            <h2 className="text-2xl">{title}</h2>
            {note && <p className="mt-1 max-w-[70ch] text-sm text-ink-2">{note}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      <div className={flush ? "overflow-x-auto" : cx("px-5 pb-5", !title && "pt-5")}>{children}</div>
    </section>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 px-5 py-8">
      <p className="font-head text-xl font-semibold">{title}</p>
      {children && <p className="max-w-[60ch] text-ink-2">{children}</p>}
      {action}
    </div>
  );
}

export function Code({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx("font-code text-[0.92em] font-medium tracking-tight", className)}>{children}</span>
  );
}

export function Facts({ items }: { items: [label: ReactNode, value: ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-x-6 gap-y-4">
      {items.map(([label, value], i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the list is fixed for each page
        <div key={i} className="min-w-0">
          <dt className="text-xs text-ink-3">{label}</dt>
          <dd className="mt-0.5 font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
