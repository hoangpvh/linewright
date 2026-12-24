import { first } from "@/server/web";
import { type LabelSize, labelSizes } from "./sheet";
import { type SymbolKind, symbols } from "./symbol";

type Query = Record<string, string | string[] | undefined>;

export function labelLook(query: Query): { size: LabelSize; symbol: SymbolKind } {
  const size = first(query.size) as LabelSize;
  const symbol = first(query.symbol) as SymbolKind;
  return {
    size: labelSizes.includes(size) ? size : "sheet",
    symbol: symbols.includes(symbol) ? symbol : "qr",
  };
}

export function numberParam(value: string | string[] | undefined, fallback: number, max: number): number {
  const number = Math.trunc(Number(first(value)));
  return Number.isFinite(number) && number >= 1 ? Math.min(number, max) : fallback;
}
