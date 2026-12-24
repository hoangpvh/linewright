"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { LanguageSwitch } from "@/i18n/language-switch";
import { Dialog } from "@/ui/dialog";
import { Icon } from "@/ui/icons";
import { Code } from "@/ui/layout";
import { useScanReason } from "@/ui/scan-reason";
import { Mark } from "@/ui/status";
import { BigButton } from "./big-button";
import type { TerminalEngine } from "./engine";
import { completeTyped } from "./flow";
import { useClock } from "./panel";
import type { StationState } from "./protocol";
import { play } from "./sound";
import type { LogEntry, Operator } from "./store";

export function OperatorDialog({
  open,
  onClose,
  state,
  operator,
  engine,
}: {
  open: boolean;
  onClose: () => void;
  state: StationState;
  operator: Operator | null;
  engine: TerminalEngine;
}) {
  const t = useTranslations("station.operator");
  return (
    <Dialog open={open} onClose={onClose} title={t("choose")} wide>
      {state.operators.length ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
          {state.operators.map((person) => (
            <li key={person.id}>
              <BigButton
                look={person.id === operator?.id ? "solid" : "line"}
                aria-pressed={person.id === operator?.id}
                className="w-full justify-start text-left"
                onClick={() => {
                  void engine.signIn(person);
                  onClose();
                }}
              >
                {person.name}
              </BigButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-lg text-ink-2">{t("empty")}</p>
      )}
      {operator && (
        <BigButton
          look="line"
          className="mt-5"
          onClick={() => {
            void engine.setOperator(null);
            onClose();
          }}
        >
          {t("sign_out", { name: operator.name })}
        </BigButton>
      )}
    </Dialog>
  );
}

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

export function TypingDialog({
  open,
  onClose,
  orderCode,
  onCode,
}: {
  open: boolean;
  onClose: () => void;
  orderCode: string | null;
  onCode: (code: string) => void;
}) {
  const t = useTranslations("station.typing");
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) input.current?.focus();
    else setText("");
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} title={t("title")}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const code = completeTyped(text, orderCode);
          if (!code) return;
          onClose();
          onCode(code);
        }}
      >
        <label className="text-lg font-semibold">
          {t("label")}
          <input
            ref={input}
            value={text}
            onChange={(event) => setText(event.target.value)}
            inputMode="none"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="control mt-1.5 min-h-16! font-code text-3xl! uppercase"
          />
        </label>
        <p className="text-ink-2">
          {orderCode && <>{t("hint", { example: completeTyped("42", orderCode) })} </>}
          {t("hint_plain")}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {DIGITS.map((digit) => (
            <BigButton
              key={digit}
              look="line"
              className={digit === "0" ? "col-start-2 text-3xl!" : "text-3xl!"}
              onClick={() => setText(text + digit)}
            >
              {digit}
            </BigButton>
          ))}
          <BigButton look="line" aria-label={t("erase")} onClick={() => setText(text.slice(0, -1))}>
            <Icon name="left" size={28} />
          </BigButton>
        </div>
        <BigButton type="submit" disabled={!text.trim()}>
          {t("submit")}
        </BigButton>
      </form>
    </Dialog>
  );
}

export function LateDialog({
  open,
  onClose,
  entries,
  state,
  engine,
}: {
  open: boolean;
  onClose: () => void;
  entries: LogEntry[];
  state: StationState;
  engine: TerminalEngine;
}) {
  const t = useTranslations("station.late");
  const explain = useScanReason();
  const clock = useClock(state.workspace.timezone);
  return (
    <Dialog open={open && entries.length > 0} onClose={onClose} title={t("title")} wide>
      <p className="mb-4 text-lg text-ink-2">{t("note")}</p>
      <ul className="flex flex-col">
        {entries.map((entry) => {
          const { title, body } = explain(entry.reason!, entry.detail);
          return (
            <li
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-4 border-t border-rule py-4"
            >
              <div className="flex max-w-[44ch] gap-3">
                <Mark tone="stop" size={16} className="mt-2 text-stop" />
                <div>
                  <p className="text-xl">
                    <Code className="font-bold">{entry.code}</Code>
                    <span className="ml-3 text-base text-ink-3">{clock(entry.at)}</span>
                  </p>
                  <p className="font-semibold">{title}</p>
                  <p className="text-ink-2">{body}</p>
                </div>
              </div>
              <BigButton look="line" onClick={() => void engine.acknowledge(entry.id)}>
                {t("understood")}
              </BigButton>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}

function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule py-3 last:border-b-0">
      <span className="text-lg font-semibold">{label}</span>
      <div className="flex gap-2">{children}</div>
    </div>
  );
}

export function SettingsDialog({
  open,
  onClose,
  online,
  muted,
  onMute,
  offlineReady,
}: {
  open: boolean;
  onClose: () => void;
  online: boolean;
  muted: boolean;
  onMute: (muted: boolean) => void;
  offlineReady: boolean;
}) {
  const t = useTranslations("station.settings");
  const common = useTranslations("common");
  const [full, setFull] = useState(false);
  useEffect(() => {
    const update = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);
  return (
    <Dialog open={open} onClose={onClose} title={t("title")}>
      <Setting label={t("sound")}>
        <BigButton look="line" aria-pressed={!muted} onClick={() => onMute(!muted)}>
          <Icon name={muted ? "mute" : "volume"} size={26} />
          {muted ? t("sound_off") : t("sound_on")}
        </BigButton>
        <BigButton
          look="line"
          disabled={muted}
          onClick={() => {
            play("good", false);
            setTimeout(() => play("bad", false), 900);
          }}
        >
          {t("sound_test")}
        </BigButton>
      </Setting>
      {typeof document !== "undefined" && document.fullscreenEnabled && (
        <Setting label={t("fullscreen")}>
          <BigButton
            look="line"
            onClick={() =>
              void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen())
            }
          >
            {full ? t("fullscreen_off") : t("fullscreen_on")}
          </BigButton>
        </Setting>
      )}
      <Setting label={common("language")}>
        {online ? (
          <LanguageSwitch full className="[&_button]:min-h-14 [&_button]:px-4 [&_button]:text-lg" />
        ) : (
          <p className="text-ink-2">{t("language_offline")}</p>
        )}
      </Setting>
      <p className="pt-4 text-ink-2">{offlineReady ? t("offline_ready") : t("offline_not_ready")}</p>
    </Dialog>
  );
}
