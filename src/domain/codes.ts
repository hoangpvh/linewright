/**
 * Every code that is printed or scanned uses A-Z, 0-9 and a few safe signs, so that it survives any barcode
 * format and any keyboard layout a USB scanner pretends to be.
 */
export const CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,31}$/;

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

const SERIAL = /^(.+)-(\d{4})$/;

export function serialNumber(orderCode: string, number: number): string {
  return `${orderCode}-${String(number).padStart(4, "0")}`;
}

export function parseSerial(serial: string): { orderCode: string; number: number } | null {
  const match = SERIAL.exec(serial);
  return match ? { orderCode: match[1]!, number: Number(match[2]) } : null;
}

export function orderCode(yearMonth: string, sequence: number): string {
  return `WO${yearMonth}-${String(sequence).padStart(3, "0")}`;
}

export const labelText = {
  lot: (code: string) => `LOT:${code}`,
  badge: (code: string) => `BADGE:${code}`,
  order: (code: string) => `ORDER:${code}`,
  defect: (code: string) => `DEFECT:${code}`,
  pass: "DO:PASS",
} as const;

export type Scanned =
  | { kind: "unit" | "lot" | "badge" | "order" | "defect"; code: string }
  | { kind: "pass" }
  | { kind: "unreadable"; raw: string };

const PREFIXES = { LOT: "lot", BADGE: "badge", ORDER: "order", DEFECT: "defect" } as const;

/** Tells what a scanned label is. Unprefixed text is a unit serial number. */
export function classify(raw: string): Scanned {
  const text = normalizeCode(raw);
  if (text === labelText.pass) return { kind: "pass" };
  const [prefix, rest] = text.includes(":") ? text.split(":", 2) : [null, text];
  const code = rest ?? "";
  if (!CODE_PATTERN.test(code)) return { kind: "unreadable", raw: text.slice(0, 60) };
  if (prefix === null) return { kind: "unit", code };
  const kind = PREFIXES[prefix as keyof typeof PREFIXES];
  return kind ? { kind, code } : { kind: "unreadable", raw: text.slice(0, 60) };
}
