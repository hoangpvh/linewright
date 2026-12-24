import type { ReactNode } from "react";
import { cx } from "./cx";

export type Tone = "pass" | "stop" | "wait" | "info" | "idle";

export const TONE_TEXT: Record<Tone, string> = {
  pass: "text-pass",
  stop: "text-stop",
  wait: "text-wait",
  info: "text-info",
  idle: "text-ink-3",
};

/** Every state has its own shape, so it reads without colour: disc, square, triangle, diamond, ring. */
export function Mark({ tone, size = 12, className }: { tone: Tone; size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 12 12"
      width={size}
      height={size}
      aria-hidden="true"
      className={cx("shrink-0", className)}
    >
      {tone === "pass" && <circle cx="6" cy="6" r="5" fill="currentColor" />}
      {tone === "stop" && <rect x="1" y="1" width="10" height="10" fill="currentColor" />}
      {tone === "wait" && <path d="M6 0.5 11.7 11H0.300z" fill="currentColor" />}
      {tone === "info" && <path d="M6 0.3 11.7 6 6 11.7 0.3 6z" fill="currentColor" />}
      {tone === "idle" && (
        <circle cx="6" cy="6" r="4.250" fill="none" stroke="currentColor" strokeWidth="1.5" />
      )}
    </svg>
  );
}

export function Status({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold",
        TONE_TEXT[tone],
      )}
    >
      <Mark tone={tone} />
      {children}
    </span>
  );
}

const NOTICES: Record<Tone, string> = {
  pass: "border-pass bg-pass-soft",
  stop: "border-stop bg-stop-soft",
  wait: "border-wait-fill bg-wait-soft",
  info: "border-info bg-info-soft",
  idle: "border-rule-2 bg-panel",
};

export function Notice({
  tone,
  title,
  children,
  role,
}: {
  tone: Tone;
  title?: ReactNode;
  children?: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div role={role} className={cx("flex gap-3 rounded border px-4 py-3", NOTICES[tone])}>
      <Mark tone={tone} size={14} className={cx("mt-1.5", TONE_TEXT[tone])} />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-ink-2">{children}</div>}
      </div>
    </div>
  );
}
