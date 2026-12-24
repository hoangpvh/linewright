import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { ZXING_WASM_SHA256 } from "barcode-detector/ponyfill";
import { expect, it } from "vitest";

it("serves the reader that belongs to the installed barcode library", () => {
  const served = createHash("sha256").update(readFileSync("public/wasm/zxing_reader.wasm")).digest("hex");
  expect(served).toBe(ZXING_WASM_SHA256);
});
