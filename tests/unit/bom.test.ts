import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type BomEdge, type BomItem, explode } from "@/domain/bom";
import { ceilToStep, decimal, toText } from "@/domain/decimal";

const item = (id: string, kind: BomItem["kind"], roundingStep = "1"): BomItem => ({
  id,
  code: id.toUpperCase(),
  kind,
  roundingStep,
});
const edge = (parentId: string, componentId: string, qtyPer: string, scrapPct = "0"): BomEdge => ({
  parentId,
  componentId,
  qtyPer,
  scrapPct,
});

const items = [
  item("lamp", "product"),
  item("board", "subassembly"),
  item("led", "material"),
  item("screw", "material", "100"),
  item("paste", "material", "0.5"),
];

describe("explode", () => {
  it("multiplies through levels, adds scrap at each one and rounds up once", () => {
    const result = explode("lamp", 1000, items, [
      edge("lamp", "board", "1", "1"),
      edge("lamp", "screw", "4", "2"),
      edge("board", "led", "12", "2"),
      edge("board", "paste", "0.35"),
    ]);
    expect(result).toEqual({
      ok: true,
      requirements: expect.arrayContaining([
        { itemId: "led", qtyPerUnit: "12", qtyRequired: "12363" },
        { itemId: "screw", qtyPerUnit: "4", qtyRequired: "4100" },
        { itemId: "paste", qtyPerUnit: "0.35", qtyRequired: "353.5" },
      ]),
    });
  });

  it("sums a material used on several branches before rounding", () => {
    const result = explode("lamp", 1, items, [
      edge("lamp", "board", "1"),
      edge("lamp", "led", "0.4"),
      edge("board", "led", "0.4"),
    ]);
    expect(result).toMatchObject({ requirements: [{ itemId: "led", qtyPerUnit: "0.8", qtyRequired: "1" }] });
  });

  it("names the loop when an assembly contains itself", () => {
    const loop = [...items, item("frame", "subassembly")];
    const result = explode("lamp", 1, loop, [
      edge("lamp", "board", "1"),
      edge("board", "frame", "1"),
      edge("frame", "board", "1"),
    ]);
    expect(result).toEqual({ ok: false, problem: "cycle", path: ["BOARD", "FRAME", "BOARD"] });
  });

  it("names the assembly that has no bill of materials", () => {
    expect(explode("lamp", 1, items, [edge("lamp", "board", "1")])).toEqual({
      ok: false,
      problem: "no_bom",
      code: "BOARD",
    });
  });

  it("stays exact where floating point does not", () => {
    const result = explode("lamp", 3, items, [edge("lamp", "paste", "0.1")]);
    expect(result).toMatchObject({ requirements: [{ qtyRequired: "0.5" }] });
    expect(toText(ceilToStep(decimal("0.3"), decimal("0.1")))).toBe("0.3");
  });
});

describe("ceilToStep", () => {
  it("returns the smallest multiple of the step that covers the need", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000_000 }),
        fc.integer({ min: 1, max: 50_000 }),
        (need, step) => {
          const value = decimal((need / 1000).toFixed(3));
          const by = decimal((step / 1000).toFixed(3));
          const rounded = Math.round(Number(toText(ceilToStep(value, by))) * 1000);
          expect(rounded % step).toBe(0);
          expect(rounded).toBeGreaterThanOrEqual(need);
          expect(rounded - need).toBeLessThan(step);
        },
      ),
    );
  });
});
