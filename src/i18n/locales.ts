import en from "./messages/en.json";
import vi from "./messages/vi.json";

export const locales = ["en", "vi"] as const;
export type Locale = (typeof locales)[number];
export const LOCALE_COOKIE = "lw_locale";

export type Messages = typeof en;

export function messagesFor(locale: Locale): Messages {
  return locale === "vi" ? (vi as Messages) : en;
}

export function toLocale(value: string | null | undefined): Locale {
  return value === "vi" ? "vi" : "en";
}
