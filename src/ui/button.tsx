import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps } from "react";
import { cx } from "./cx";

export type ButtonLook = "solid" | "line" | "stop" | "bare";
type Size = "md" | "sm";

const LOOKS: Record<ButtonLook, string> = {
  solid: "bg-ink text-white border-ink hover:bg-steel-3 hover:border-steel-3",
  line: "bg-transparent text-ink border-rule-2 hover:border-ink hover:bg-sheet",
  stop: "bg-stop text-white border-stop hover:bg-[#8f1a14] hover:border-[#8f1a14]",
  bare: "bg-transparent text-ink border-transparent underline decoration-rule-2 hover:decoration-ink",
};
const SIZES: Record<Size, string> = {
  md: "min-h-11 px-4 text-base",
  sm: "min-h-9 px-3 text-sm",
};

export function buttonClass(look: ButtonLook = "solid", size: Size = "md", extra?: string): string {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded border font-semibold no-underline transition-colors duration-100",
    "disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:cursor-not-allowed aria-disabled:opacity-55",
    LOOKS[look],
    SIZES[size],
    extra,
  );
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: ButtonLook; size?: Size };

export function Button({ look, size, className, type = "button", ...rest }: ButtonProps) {
  return <button type={type} className={buttonClass(look, size, className)} {...rest} />;
}

type LinkButtonProps = ComponentProps<typeof Link> & { look?: ButtonLook; size?: Size };

export function LinkButton({ look, size, className, ...rest }: LinkButtonProps) {
  return <Link className={buttonClass(look, size, className)} {...rest} />;
}
