import { describe, expect, it } from "vitest";
import { type KeyPress, WedgeReader } from "@/terminal/wedge";

const SHIFTED: Record<string, string> = { ":": "Semicolon", _: "Minus" };
const PLAIN: Record<string, string> = { "-": "Minus", ".": "Period", "/": "Slash" };

function keyOf(character: string): Pick<KeyPress, "code" | "shiftKey"> {
  if (/[A-Z]/.test(character)) return { code: `Key${character}`, shiftKey: true };
  if (/\d/.test(character)) return { code: `Digit${character}`, shiftKey: false };
  if (SHIFTED[character]) return { code: SHIFTED[character], shiftKey: true };
  return { code: PLAIN[character]!, shiftKey: false };
}

/** Types like a scanner. "layout" says which character the operating system would show for each key. */
function type(
  reader: WedgeReader,
  text: string,
  options: { from?: number; gap?: number; layout?: string } = {},
) {
  const { from = 1000, gap = 8, layout } = options;
  let at = from;
  for (const [index, character] of [...text].entries()) {
    reader.press({ ...keyOf(character), key: layout?.[index] ?? character, timeStamp: at });
    at += gap;
  }
  return reader.press({ code: "Enter", key: "Enter", shiftKey: false, timeStamp: at });
}

describe("USB scanner", () => {
  it("reads every kind of label", () => {
    for (const label of ["WO2612-007-0042", "LOT:LED-7", "BADGE:OP-01", "DEFECT:COLD_J", "DO:PASS"])
      expect(type(new WedgeReader(), label)).toEqual({ scanned: label, partOfScan: true });
  });
  it("does not depend on the keyboard layout or on Vietnamese typing software", () => {
    expect(type(new WedgeReader(), "WO2612-007", { layout: "ZƠéàê1é)ưè" }).scanned).toBe("WO2612-007");
  });
  it("forgets keys that a person pressed before", () => {
    const reader = new WedgeReader();
    reader.press({ code: "KeyA", key: "a", shiftKey: false, timeStamp: 100 });
    expect(type(reader, "WO2612-007-0042", { from: 900 }).scanned).toBe("WO2612-007-0042");
  });
  it("leaves Enter alone when nothing was scanned, so that buttons work from the keyboard", () => {
    const enter = { code: "Enter", key: "Enter", shiftKey: false, timeStamp: 5000 };
    expect(new WedgeReader().press(enter)).toEqual({ scanned: null, partOfScan: false });
    expect(type(new WedgeReader(), "WO2612", { gap: 400 }).scanned).toBeNull();
  });
  it("starts from nothing after each scan", () => {
    const reader = new WedgeReader();
    type(reader, "LOT:A1");
    expect(type(reader, "LOT:B2", { from: 1100 }).scanned).toBe("LOT:B2");
  });
});
