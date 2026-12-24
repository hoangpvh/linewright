import Link from "next/link";
import { useTranslations } from "next-intl";

/** Previous and next for long lists. `href` builds the address of a page number, starting at 0. */
export function Pages({
  page,
  size,
  total,
  href,
}: {
  page: number;
  size: number;
  total: number;
  href: (page: number) => string;
}) {
  const t = useTranslations("orders");
  if (total <= size) return null;
  const from = page * size + 1;
  const link = "font-semibold underline";
  return (
    <nav className="flex flex-wrap items-center gap-5 border-t border-rule px-5 py-3 text-sm">
      <span className="mr-auto text-ink-2">
        {t("units_shown", { from, to: Math.min(total, from + size - 1), total })}
      </span>
      {page > 0 && (
        <Link href={href(page - 1)} className={link} scroll={false}>
          {t("previous_page")}
        </Link>
      )}
      {from + size - 1 < total && (
        <Link href={href(page + 1)} className={link} scroll={false}>
          {t("next_page")}
        </Link>
      )}
    </nav>
  );
}
