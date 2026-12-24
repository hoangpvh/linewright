"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { close, release, removeDraft } from "@/app/w/[slug]/orders/actions";
import { ActionButton } from "@/ui/action-button";

type Props = { slug: string; code: string };

export function ReleaseButton({ slug, code, qty }: Props & { qty: number }) {
  const t = useTranslations("orders");
  const router = useRouter();
  return (
    <ActionButton
      look="solid"
      action={() => release(slug, code)}
      onDone={() => router.refresh()}
      confirm={{
        title: t("release_title", { code }),
        body: t("release_body", { qty }),
        button: t("release"),
      }}
    >
      {t("release")}
    </ActionButton>
  );
}

export function CloseButton({ slug, code }: Props) {
  const t = useTranslations("orders");
  const router = useRouter();
  return (
    <ActionButton
      action={() => close(slug, code)}
      onDone={() => router.refresh()}
      confirm={{ title: t("close_title", { code }), body: t("close_body"), button: t("close") }}
    >
      {t("close")}
    </ActionButton>
  );
}

export function DeleteDraftButton({ slug, code }: Props) {
  const t = useTranslations("orders");
  const common = useTranslations("common");
  const router = useRouter();
  return (
    <ActionButton
      action={() => removeDraft(slug, code)}
      onDone={() => router.push(`/w/${slug}/orders?show=draft`)}
      confirm={{ title: t("delete_title", { code }), body: t("delete_body"), button: common("delete") }}
    >
      {common("delete")}
    </ActionButton>
  );
}
