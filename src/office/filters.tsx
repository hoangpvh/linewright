import Link from "next/link";
import { cx } from "@/ui/cx";

export function Filters({
  label,
  options,
}: {
  label: string;
  options: { href: string; text: string; active: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1 border-b-2 border-ink">
      {options.map(({ href, text, active }) => (
        <Link
          key={href}
          href={href}
          aria-current={active ? "page" : undefined}
          className={cx(
            "-mb-0.5 flex min-h-11 items-center rounded-t border-2 border-b-0 px-4 font-semibold no-underline",
            active ? "border-ink bg-panel" : "border-transparent text-ink-2 hover:text-ink hover:underline",
          )}
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}
