"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ActionButton } from "@/ui/action-button";
import { joinWorkshop } from "./actions";

export function AcceptInvite({ token }: { token: string }) {
  const t = useTranslations("auth.invite");
  const router = useRouter();
  return (
    <ActionButton look="solid" action={() => joinWorkshop(token)} onDone={(path) => router.push(path)}>
      {t("accept")}
    </ActionButton>
  );
}
