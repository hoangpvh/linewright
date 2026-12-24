import type { Messages } from "@/i18n/locales";

export type ErrorKey = keyof Messages["errors"];

/** An expected refusal that is shown to the person, in their language. Anything else is a bug. */
export class Refusal extends Error {
  constructor(
    readonly key: ErrorKey,
    readonly detail: Record<string, string | number> = {},
    readonly field?: string,
  ) {
    super(key);
    this.name = "Refusal";
  }
}

export function violatedConstraint(error: unknown): string | null {
  for (let e = error; e instanceof Error; e = e.cause) {
    const code = (e as { code?: string }).code;
    if (code === "23505" || code === "23503") return (e as { constraint?: string }).constraint ?? "unknown";
  }
  return null;
}
