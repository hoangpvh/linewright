/** Exact decimal numbers. Quantities are multiplied down a bill of materials, where floating point drifts. */
export type Decimal = { readonly digits: bigint; readonly scale: number };

export function decimal(text: string | number): Decimal {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(String(text).trim());
  if (!match) throw new Error(`Not a decimal: ${text}`);
  const fraction = match[3] ?? "";
  const digits = BigInt(`${match[1]}${match[2]}${fraction}`);
  return { digits, scale: fraction.length };
}

export const ONE = decimal("1");
export const ZERO = decimal("0");

function rescale(value: Decimal, scale: number): bigint {
  return value.digits * 10n ** BigInt(scale - value.scale);
}

export function multiply(a: Decimal, b: Decimal): Decimal {
  return { digits: a.digits * b.digits, scale: a.scale + b.scale };
}

export function add(a: Decimal, b: Decimal): Decimal {
  const scale = Math.max(a.scale, b.scale);
  return { digits: rescale(a, scale) + rescale(b, scale), scale };
}

export function percentOnTop(percent: Decimal): Decimal {
  return add(ONE, { digits: percent.digits, scale: percent.scale + 2 });
}

export function ceilToStep(value: Decimal, step: Decimal): Decimal {
  if (step.digits <= 0n) throw new Error("Rounding step must be positive");
  const scale = Math.max(value.scale, step.scale);
  const v = rescale(value, scale);
  const s = rescale(step, scale);
  const steps = v <= 0n ? v / s : (v + s - 1n) / s;
  return { digits: steps * s, scale };
}

export function roundTo(value: Decimal, scale: number): Decimal {
  if (value.scale <= scale) return value;
  const divisor = 10n ** BigInt(value.scale - scale);
  const half = value.digits < 0n ? -divisor / 2n : divisor / 2n;
  return { digits: (value.digits + half) / divisor, scale };
}

export function toText(value: Decimal): string {
  const negative = value.digits < 0n;
  const padded = (negative ? -value.digits : value.digits).toString().padStart(value.scale + 1, "0");
  const whole = padded.slice(0, padded.length - value.scale);
  const fraction = value.scale ? padded.slice(-value.scale).replace(/0+$/, "") : "";
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}
