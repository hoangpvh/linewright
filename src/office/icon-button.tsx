import type { ButtonHTMLAttributes } from "react";
import { Icon, type IconName } from "@/ui/icons";

export function IconButton({
  icon,
  label,
  ...rest
}: { icon: IconName; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="flex size-11 items-center justify-center rounded text-ink-2 hover:bg-sheet hover:text-ink disabled:opacity-30"
      {...rest}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}
