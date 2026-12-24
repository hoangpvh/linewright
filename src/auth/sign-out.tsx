"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { authClient } from "./client";

export function SignOut({ className }: { className?: string }) {
  const t = useTranslations("auth");
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      disabled={pending}
      className={className}
      onClick={async () => {
        setPending(true);
        await authClient.signOut().catch(() => null);
        window.location.assign("/");
      }}
    >
      {t("sign_out")}
    </button>
  );
}
