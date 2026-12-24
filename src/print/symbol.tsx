import "server-only";
import { toSVG } from "bwip-js/node";

export const symbols = ["qr", "code128"] as const;
export type SymbolKind = (typeof symbols)[number];

export function symbolImage(kind: SymbolKind, text: string): string {
  const svg = kind === "qr" ? toSVG({ bcid: "qrcode", text }) : toSVG({ bcid: "code128", text, height: 11 });
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The text is always printed next to a symbol, so the image itself stays silent for screen readers. */
export function CodeSymbol({
  kind,
  text,
  className,
}: {
  kind: SymbolKind;
  text: string;
  className?: string;
}) {
  // biome-ignore lint/performance/noImgElement: the drawing is inside the address, there is nothing to optimise
  return <img src={symbolImage(kind, text)} alt="" className={className} />;
}
