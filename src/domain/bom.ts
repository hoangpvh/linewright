import {
  add,
  ceilToStep,
  type Decimal,
  decimal,
  multiply,
  ONE,
  percentOnTop,
  roundTo,
  toText,
  ZERO,
} from "./decimal";

export type BomItem = {
  id: string;
  code: string;
  kind: "product" | "subassembly" | "material";
  roundingStep: string;
};
export type BomEdge = { parentId: string; componentId: string; qtyPer: string; scrapPct: string };
export type Requirement = { itemId: string; qtyPerUnit: string; qtyRequired: string };

export type BomProblem =
  | { problem: "no_bom"; code: string }
  | { problem: "cycle"; path: string[] }
  | { problem: "too_deep"; code: string };

export type Explosion = { ok: true; requirements: Requirement[] } | ({ ok: false } & BomProblem);

const MAX_DEPTH = 12;

/**
 * Explodes a product through its subassemblies down to materials. Scrap applies at every level.
 * Quantities are rounded up once, after all branches are summed: rounding per level would over-order.
 */
export function explode(productId: string, orderQty: number, items: BomItem[], edges: BomEdge[]): Explosion {
  const itemById = new Map(items.map((item) => [item.id, item]));
  const childrenOf = Map.groupBy(edges, (edge) => edge.parentId);
  const net = new Map<string, Decimal>();
  const gross = new Map<string, Decimal>();
  let failure: BomProblem | null = null;

  const visit = (itemId: string, netPer: Decimal, grossPer: Decimal, path: string[]): void => {
    if (failure) return;
    const item = itemById.get(itemId);
    if (!item) throw new Error(`Unknown item ${itemId}`);
    if (path.includes(itemId)) {
      const loop = [...path.slice(path.indexOf(itemId)), itemId];
      failure = { problem: "cycle", path: loop.map((id) => itemById.get(id)?.code ?? id) };
      return;
    }
    if (item.kind === "material") {
      net.set(itemId, add(net.get(itemId) ?? ZERO, netPer));
      gross.set(itemId, add(gross.get(itemId) ?? ZERO, grossPer));
      return;
    }
    if (path.length >= MAX_DEPTH) {
      failure = { problem: "too_deep", code: item.code };
      return;
    }
    const children = childrenOf.get(itemId);
    if (!children?.length) {
      failure = { problem: "no_bom", code: item.code };
      return;
    }
    for (const edge of children) {
      const qty = decimal(edge.qtyPer);
      const withScrap = multiply(qty, percentOnTop(decimal(edge.scrapPct)));
      visit(edge.componentId, multiply(netPer, qty), multiply(grossPer, withScrap), [...path, itemId]);
    }
  };

  visit(productId, ONE, ONE, []);
  if (failure) return { ok: false, ...(failure as BomProblem) };

  const qty = decimal(orderQty);
  const requirements = [...gross].map(([itemId, grossPer]) => {
    const step = decimal(itemById.get(itemId)?.roundingStep ?? "1");
    return {
      itemId,
      qtyPerUnit: toText(roundTo(net.get(itemId) ?? ZERO, 6)),
      qtyRequired: toText(ceilToStep(multiply(grossPer, qty), step)),
    };
  });
  return { ok: true, requirements };
}
