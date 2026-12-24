"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { classify } from "@/domain/codes";
import { Icon } from "@/ui/icons";

/** Works with a USB scanner as well: a scanned lot or order label opens its page directly. */
export function SearchBox({ slug }: { slug: string }) {
  const t = useTranslations("office");
  const router = useRouter();
  return (
    <search className="w-full min-w-0 sm:w-80">
      <form
        className="flex"
        onSubmit={(event) => {
          event.preventDefault();
          const input = event.currentTarget.elements.namedItem("q") as HTMLInputElement;
          const text = input.value.trim();
          if (!text) return;
          const found = classify(text);
          const base = `/w/${slug}`;
          if (found.kind === "lot") router.push(`${base}/lots/${found.code}`);
          else if (found.kind === "order") router.push(`${base}/orders/${found.code}`);
          else router.push(`${base}/trace?q=${encodeURIComponent(text)}`);
          input.select();
        }}
      >
        <input
          name="q"
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          autoComplete="off"
          className="min-h-10 min-w-0 flex-1 rounded-l border border-steel-3 bg-steel-2 px-3 text-sm text-on-steel placeholder:text-on-steel-2"
        />
        <button
          type="submit"
          aria-label={t("search_button")}
          className="rounded-r border border-l-0 border-steel-3 bg-steel-2 px-3 hover:bg-steel-3"
        >
          <Icon name="search" size={18} />
        </button>
      </form>
    </search>
  );
}
