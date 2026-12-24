import "server-only";
import { eq, sql } from "drizzle-orm";
import type { Locale } from "@/i18n/locales";
import { type Actor, record } from "../audit";
import type { Tx } from "../db/client";
import { item, line, lot, station } from "../db/schema";
import { Refusal } from "../errors";
import { saveLine, saveStation } from "./floor";
import { type BomLineInput, saveBom, saveItem, saveRoute } from "./master";

type Text = Record<Locale, string>;
const text = (en: string, vi: string): Text => ({ en, vi });

const LINE = {
  code: "L1",
  name: text("Assembly line 1", "Chuyền lắp ráp 1"),
  shiftTarget: 240,
  stallMinutes: 8,
};

const STATIONS = {
  "ASM-1": text("Board assembly", "Lắp bo mạch"),
  "ASM-2": text("Final assembly", "Lắp hoàn thiện"),
  "TST-1": text("Function test 1", "Kiểm tra chức năng 1"),
  "TST-2": text("Function test 2", "Kiểm tra chức năng 2"),
  "PAK-1": text("Packing", "Đóng gói"),
} as const;
type StationCode = keyof typeof STATIONS;

const PIECES = text("pcs", "cái");

const ITEMS = {
  "PLUG-W1": { kind: "product", name: text("Wi-Fi smart plug", "Ổ cắm thông minh Wi-Fi") },
  "PCBA-W1": { kind: "subassembly", name: text("Control board", "Bo điều khiển") },
  "PCB-W1": { kind: "material", name: text("Bare circuit board", "Bo mạch trần") },
  "MCU-32": { kind: "material", name: text("Wi-Fi module", "Mô-đun Wi-Fi") },
  "RLY-16": { kind: "material", name: text("Relay 16 A", "Rơ-le 16 A") },
  "CAP-470": { kind: "material", name: text("Capacitor 470 µF", "Tụ điện 470 µF"), step: "10" },
  WIRE: { kind: "material", name: text("Solder wire", "Dây thiếc hàn"), unit: "g", step: "50" },
  "HSG-W1": { kind: "material", name: text("Housing, white", "Vỏ nhựa trắng") },
  "SCR-M2": { kind: "material", name: text("Screw M2 × 6", "Vít M2 × 6"), step: "100" },
  "BOX-W1": { kind: "material", name: text("Gift box", "Hộp giấy") },
} as const satisfies Record<
  string,
  { kind: "product" | "subassembly" | "material"; name: Text; unit?: string; step?: string }
>;
type ItemCode = keyof typeof ITEMS;

const BOARD_LINES: [ItemCode, qty: string, scrap: string][] = [
  ["PCB-W1", "1", "0.5"],
  ["MCU-32", "1", "0.2"],
  ["RLY-16", "1", "0.5"],
  ["CAP-470", "2", "1"],
  ["WIRE", "1.8", "10"],
];
const PRODUCT_LINES: [ItemCode, qty: string, scrap: string][] = [
  ["PCBA-W1", "1", "1"],
  ["HSG-W1", "1", "1"],
  ["SCR-M2", "4", "3"],
  ["BOX-W1", "1", "0.5"],
];
const ROUTE: {
  name: Text;
  kind: "process" | "inspect";
  cycle: number;
  at: StationCode[];
  traced: ItemCode[];
}[] = [
  {
    name: text("Board assembly", "Lắp bo mạch"),
    kind: "process",
    cycle: 95,
    at: ["ASM-1"],
    traced: ["PCB-W1", "MCU-32", "RLY-16", "CAP-470"],
  },
  {
    name: text("Final assembly", "Lắp hoàn thiện"),
    kind: "process",
    cycle: 80,
    at: ["ASM-2"],
    traced: ["HSG-W1"],
  },
  {
    name: text("Function test", "Kiểm tra chức năng"),
    kind: "inspect",
    cycle: 150,
    at: ["TST-1", "TST-2"],
    traced: [],
  },
  { name: text("Packing", "Đóng gói"), kind: "process", cycle: 45, at: ["PAK-1"], traced: [] },
];
const LOTS: [item: ItemCode, code: string, supplier: Text, qty: string][] = [
  ["PCB-W1", "PCB-6L01", text("Supplier A", "NCC A"), "1500"],
  ["MCU-32", "MCU-6L07", text("Supplier B", "NCC B"), "1500"],
  ["RLY-16", "RLY-6K22", text("Supplier B", "NCC B"), "1500"],
  ["CAP-470", "CAP-6K15", text("Supplier C", "NCC C"), "3000"],
  ["CAP-470", "CAP-6L02", text("Supplier C", "NCC C"), "3000"],
  ["HSG-W1", "HSG-6L03", text("Supplier D", "NCC D"), "1500"],
];

export type Example = {
  lineId: string;
  productId: string;
  stations: Record<StationCode, string>;
  items: Record<ItemCode, string>;
};

/** A small, made-up product with everything needed to release an order. */
export async function loadExample(tx: Tx, actor: Actor, locale: Locale): Promise<Example> {
  const [taken] = await tx.select({ id: line.id }).from(line).where(eq(line.code, LINE.code));
  const codes = Object.keys(ITEMS);
  const [clash] = await tx.select({ id: item.id }).from(item).where(sql`${item.code} in ${codes}`);
  const [used] = await tx
    .select({ id: station.id })
    .from(station)
    .where(sql`${station.code} in ${Object.keys(STATIONS)}`);
  if (taken || clash || used) throw new Refusal("example_exists");

  const lineId = await saveLine(tx, actor, null, { ...LINE, name: LINE.name[locale] });
  const stations = {} as Example["stations"];
  for (const [code, name] of Object.entries(STATIONS)) {
    stations[code as StationCode] = await saveStation(tx, actor, null, { lineId, code, name: name[locale] });
  }
  const items = {} as Example["items"];
  for (const [code, spec] of Object.entries(ITEMS) as [ItemCode, (typeof ITEMS)[ItemCode]][]) {
    items[code] = await saveItem(tx, actor, null, {
      code,
      name: spec.name[locale],
      kind: spec.kind,
      unit: "unit" in spec ? spec.unit : PIECES[locale],
      roundingStep: "step" in spec ? spec.step : "1",
      reworkLimit: 3,
    });
  }
  const toLines = (lines: typeof BOARD_LINES): BomLineInput[] =>
    lines.map(([code, qtyPer, scrapPct]) => ({ componentId: items[code], qtyPer, scrapPct }));
  await saveBom(tx, actor, items["PCBA-W1"], toLines(BOARD_LINES));
  await saveBom(tx, actor, items["PLUG-W1"], toLines(PRODUCT_LINES));
  await saveRoute(
    tx,
    actor,
    items["PLUG-W1"],
    lineId,
    ROUTE.map((step) => ({
      name: step.name[locale],
      kind: step.kind,
      cycleSeconds: step.cycle,
      stationIds: step.at.map((code) => stations[code]),
      materialIds: step.traced.map((code) => items[code]),
    })),
  );
  await tx.insert(lot).values(
    LOTS.map(([code, lotCode, supplier, qtyReceived]) => ({
      workspaceId: actor.workspaceId,
      itemId: items[code],
      code: lotCode,
      supplier: supplier[locale],
      qtyReceived,
    })),
  );
  await record(tx, actor, "example.load", "PLUG-W1");
  return { lineId, productId: items["PLUG-W1"], stations, items };
}
