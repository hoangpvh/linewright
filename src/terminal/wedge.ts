export type KeyPress = Pick<KeyboardEvent, "code" | "key" | "shiftKey" | "timeStamp">;

const MAX_GAP_MS = 250;
const MIN_LENGTH = 3;
const ENDS = new Set(["Enter", "NumpadEnter", "Tab"]);
const PLAIN: Record<string, string> = {
  Minus: "-",
  Period: ".",
  Slash: "/",
  Space: " ",
  NumpadSubtract: "-",
};
const SHIFTED: Record<string, string> = { Minus: "_", Semicolon: ":" };

/**
 * A USB scanner is a fast keyboard. It is read by physical key, as if the layout were US: Vietnamese typing software
 * and other keyboard layouts would otherwise turn "WO2612" into something else.
 */
function character({ code, key, shiftKey }: KeyPress): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^(Digit|Numpad)\d$/.test(code)) return shiftKey && code.startsWith("Digit") ? key : code.slice(-1);
  const known = shiftKey ? SHIFTED[code] : PLAIN[code];
  if (known) return known;
  return key.length === 1 ? key : null;
}

/** Collects key presses into one scan. A pause means that the keys before it were not from the same scan. */
export class WedgeReader {
  private text = "";
  private last = 0;

  /** Returns the code when the scanner has finished, and says whether the key belongs to a scan in progress. */
  press(event: KeyPress): { scanned: string | null; partOfScan: boolean } {
    if (event.timeStamp - this.last > MAX_GAP_MS) this.text = "";
    this.last = event.timeStamp;
    if (ENDS.has(event.code) || ENDS.has(event.key)) {
      const scanned = this.text.length >= MIN_LENGTH ? this.text : null;
      this.text = "";
      return { scanned, partOfScan: scanned !== null };
    }
    const typed = character(event);
    if (typed) this.text += typed;
    return { scanned: null, partOfScan: this.text.length > 1 };
  }
}
