import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/ui/cx";

const LOOKS = {
  solid: "bg-ink text-white border-ink hover:bg-steel-3",
  line: "bg-white text-ink border-rule-2 hover:border-ink",
  bar: "bg-steel-2 text-on-steel border-steel-3 hover:bg-steel-3",
};

/** Large enough to be hit with a glove. */
export function BigButton({
  look = "solid",
  className,
  ...rest
}: { look?: keyof typeof LOOKS } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex min-h-16 items-center justify-center gap-3 rounded border-2 px-6 text-xl font-semibold disabled:opacity-50",
        LOOKS[look],
        className,
      )}
      {...rest}
    />
  );
}
