"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ActionForm, SubmitButton, TextField } from "@/ui/form";
import { pairDevice } from "./actions";

/** The code after "#" comes from the QR code in the office. It never reaches the server log. */
export function PairForm() {
  const t = useTranslations("pair");
  const [code, setCode] = useState("");
  useEffect(() => {
    if (!location.hash) return;
    setCode(decodeURIComponent(location.hash.slice(1)));
    history.replaceState(null, "", location.pathname);
  }, []);
  return (
    <ActionForm className="mt-6" action={pairDevice} onDone={(address) => window.location.assign(address)}>
      <TextField
        name="code"
        label={t("code")}
        value={code}
        onChange={(event) => setCode(event.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={20}
        className="[&_input]:min-h-16 [&_input]:font-code [&_input]:text-3xl [&_input]:tracking-widest [&_input]:uppercase"
      />
      <SubmitButton busy={t("busy")}>{t("button")}</SubmitButton>
    </ActionForm>
  );
}
