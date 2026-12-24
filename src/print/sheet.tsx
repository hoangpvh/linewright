import type { ReactNode } from "react";
import { cx } from "@/ui/cx";
import { CodeSymbol, type SymbolKind } from "./symbol";

export const labelSizes = ["sheet", "roll"] as const;
export type LabelSize = (typeof labelSizes)[number];

const PER_SHEET = 24;

export type Label = {
  id: string;
  code: string;
  /** The part of the code that people read out. A narrow label shows it large, on a line of its own. */
  number?: string;
  text: string;
  line1: string;
  line2?: string;
};

function LabelFace({ label, size, symbol }: { label: Label; size: LabelSize; symbol: SymbolKind }) {
  const { code, number, text, line1, line2 } = label;
  const narrow = size === "roll" && symbol === "qr";
  const words = (
    <div className="min-w-0 leading-tight">
      <p className="font-code text-[9.5pt] font-bold break-all">
        {code}
        {number && !narrow && `-${number}`}
      </p>
      {number && narrow && <p className="font-code text-[18pt] leading-none font-bold">{number}</p>}
      <p className="truncate text-[7.5pt]">{line1}</p>
      {line2 && <p className="truncate text-[7.5pt]">{line2}</p>}
    </div>
  );
  if (symbol === "qr") {
    return (
      <div className="flex h-full items-center gap-[2mm]">
        <CodeSymbol kind="qr" text={text} className={size === "sheet" ? "size-[24mm]" : "size-[18mm]"} />
        {words}
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col items-center justify-center gap-[1mm] text-center">
      <CodeSymbol
        kind="code128"
        text={text}
        className={cx("h-[12mm]", size === "sheet" ? "w-[60mm]" : "w-[45mm]")}
      />
      {words}
    </div>
  );
}

export function LabelSheets({
  labels,
  size,
  symbol,
}: {
  labels: Label[];
  size: LabelSize;
  symbol: SymbolKind;
}) {
  if (size === "roll") {
    return (
      <div className="flex flex-wrap gap-3 print:block">
        {labels.map((label) => (
          <div
            key={label.id}
            className="paper-roll h-[30mm] w-[50mm] overflow-hidden border border-rule-2 bg-white p-[2mm] text-black print:border-0"
          >
            <LabelFace {...{ label, size, symbol }} />
          </div>
        ))}
      </div>
    );
  }
  const sheets = Array.from({ length: Math.ceil(labels.length / PER_SHEET) }, (_, i) =>
    labels.slice(i * PER_SHEET, (i + 1) * PER_SHEET),
  );
  return sheets.map((sheet) => (
    <div
      key={sheet[0]!.id}
      className="paper-sheet grid h-[297mm] w-[210mm] grid-cols-3 grid-rows-8 border border-rule-2 bg-white text-black print:border-0"
    >
      {sheet.map((label) => (
        <div
          key={label.id}
          className="overflow-hidden border border-dashed border-rule px-[5mm] py-[3mm] print:border-0"
        >
          <LabelFace {...{ label, size, symbol }} />
        </div>
      ))}
    </div>
  ));
}

export function Card({
  text,
  title,
  note,
  className,
}: {
  text: string;
  title: ReactNode;
  note?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex h-[54mm] w-[86mm] break-inside-avoid items-center gap-[4mm] border border-black bg-white p-[4mm] text-black",
        className,
      )}
    >
      <CodeSymbol kind="qr" text={text} className="size-[36mm] shrink-0" />
      <div className="min-w-0">
        <p className="font-head text-[17pt] leading-tight font-bold break-words">{title}</p>
        {note && <p className="mt-[1mm] text-[9pt] leading-snug">{note}</p>}
      </div>
    </div>
  );
}
