import type { ReactNode } from "react";
import { cx } from "./cx";
import { Icon } from "./icons";

export type RailState = "done" | "here" | "failed" | "ahead";
export type RailStep = {
  seq: number;
  name: string;
  kind: "process" | "inspect";
  state?: RailState;
  /** Shown above the node: a count of waiting units, a station code. */
  above?: ReactNode;
  below?: ReactNode;
};

const NODE: Record<RailState, string> = {
  done: "bg-pass border-pass text-white",
  here: "bg-wait-fill border-ink text-ink",
  failed: "bg-stop border-stop text-white",
  ahead: "bg-sheet border-rule-2 text-ink-3",
};

/**
 * The route of a product, drawn the same way everywhere: a square is work, a diamond is an inspection.
 * Units travel from left to right.
 */
export function RouteRail({ steps, label }: { steps: RailStep[]; label: string }) {
  const captioned = steps.some((step) => step.above);
  return (
    <ol aria-label={label} className="flex min-w-fit">
      {steps.map((step, index) => {
        const state = step.state ?? "ahead";
        const last = index === steps.length - 1;
        return (
          <li
            key={step.seq}
            className="relative min-w-32 flex-1 pr-4 last:flex-none"
            aria-current={state === "here" ? "step" : undefined}
          >
            {captioned && <div className="mb-2 h-6 text-sm font-semibold">{step.above}</div>}
            {!last && (
              <span
                aria-hidden="true"
                className={cx("absolute left-3 right-0 h-1", state === "done" ? "bg-pass" : "bg-rule")}
                style={{ top: captioned ? "calc(2rem + 0.75rem - 2px)" : "calc(0.75rem - 2px)" }}
              />
            )}
            <span
              aria-hidden="true"
              className={cx(
                "relative flex size-6 items-center justify-center border-2",
                step.kind === "inspect" && "rotate-45 scale-[0.85]",
                NODE[state],
              )}
            >
              <span className={cx(step.kind === "inspect" && "-rotate-45")}>
                {state === "done" && <Icon name="check" size={14} strokeWidth={3} />}
                {state === "failed" && <Icon name="cross" size={14} strokeWidth={3} />}
              </span>
            </span>
            <p className="mt-2 text-sm font-semibold leading-tight">{step.name}</p>
            {step.below && <div className="mt-0.5 text-sm text-ink-3">{step.below}</div>}
          </li>
        );
      })}
    </ol>
  );
}
