import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Actor } from "@/server/audit";
import { db, inWorkspace, rows, type Tx } from "@/server/db/client";
import { lot, member, unit, user, workOrder } from "@/server/db/schema";
import { pairThisDevice, saveLine, saveStation } from "@/server/services/floor";
import { saveBom, saveItem, saveRoute } from "@/server/services/master";
import { createOrder, releaseOrder } from "@/server/services/orders";
import { type IncomingScan, receiveScans, type ScanType } from "@/server/services/scanning";
import { createWorkspace } from "@/server/services/workspaces";

export async function makeUser(name = "Test Owner"): Promise<string> {
  const id = randomUUID();
  await db()
    .insert(user)
    .values({ id, name, email: `${id}@example.com`, emailVerified: true });
  return id;
}

/** One line: A1 → A2 → T1 or T2 (test). LED is traced at A1, HOUSING at A2. */
export async function makeWorkshop() {
  const userId = await makeUser();
  const created = await createWorkspace({
    name: "Xưởng Thử",
    timezone: "Asia/Ho_Chi_Minh",
    locale: "en",
    owner: { userId, name: "Test Owner" },
  });
  const actor: Actor = { workspaceId: created.id, memberId: created.memberId, memberName: "Test Owner" };
  const run = <T>(work: (tx: Tx) => Promise<T>) => inWorkspace(created.id, work);

  const master = await run(async (tx) => {
    const lineId = await saveLine(tx, actor, null, {
      code: "L1",
      name: "Line 1",
      shiftTarget: 200,
      stallMinutes: 10,
    });
    const stations = {} as Record<"A1" | "A2" | "T1" | "T2", string>;
    for (const code of ["A1", "A2", "T1", "T2"] as const) {
      stations[code] = await saveStation(tx, actor, null, { lineId, code, name: `Station ${code}` });
    }
    const base = { unit: "pcs", roundingStep: "1", reworkLimit: 2 };
    const product = await saveItem(tx, actor, null, { ...base, code: "LAMP", name: "Lamp", kind: "product" });
    const board = await saveItem(tx, actor, null, {
      ...base,
      code: "BOARD",
      name: "Board",
      kind: "subassembly",
    });
    const led = await saveItem(tx, actor, null, { ...base, code: "LED", name: "LED", kind: "material" });
    const housing = await saveItem(tx, actor, null, {
      ...base,
      code: "HOUSING",
      name: "Housing",
      kind: "material",
    });
    await saveBom(tx, actor, board, [{ componentId: led, qtyPer: "12", scrapPct: "2" }]);
    await saveBom(tx, actor, product, [
      { componentId: board, qtyPer: "1", scrapPct: "0" },
      { componentId: housing, qtyPer: "1", scrapPct: "0" },
    ]);
    const step = { cycleSeconds: 30, materialIds: [] as string[] };
    await saveRoute(tx, actor, product, lineId, [
      { ...step, name: "Place board", kind: "process", stationIds: [stations.A1], materialIds: [led] },
      { ...step, name: "Fit housing", kind: "process", stationIds: [stations.A2], materialIds: [housing] },
      { ...step, name: "Function test", kind: "inspect", stationIds: [stations.T1, stations.T2] },
    ]);
    await tx.insert(lot).values([
      { workspaceId: created.id, itemId: led, code: "LED-A", qtyReceived: "100000" },
      { workspaceId: created.id, itemId: led, code: "LED-B", qtyReceived: "100000" },
      { workspaceId: created.id, itemId: housing, code: "HSG-A", qtyReceived: "100000" },
    ]);
    const [operator] = await tx
      .insert(member)
      .values({ workspaceId: created.id, name: "Operator", role: "operator", badgeCode: "OP-1" })
      .returning({ id: member.id });
    return { lineId, stations, product, board, led, housing, operatorId: operator!.id };
  });

  const release = (qty: number) =>
    run(async (tx) => {
      const code = await createOrder(tx, actor, "Asia/Ho_Chi_Minh", {
        itemId: master.product,
        lineId: master.lineId,
        qty,
        dueDate: "2026-12-31",
      });
      await releaseOrder(tx, actor, code);
      const [order] = await tx.select().from(workOrder).where(eq(workOrder.code, code));
      return order!;
    });

  const pair = async (code: keyof typeof master.stations) => {
    const device = await run((tx) =>
      pairThisDevice(tx, actor, { kind: "station", stationId: master.stations[code] }, `Tablet ${code}`),
    );
    return new TestStation(created.id, device.terminalId, master.operatorId, device.token);
  };

  const unitState = (serial: string) =>
    run(async (tx) => (await tx.select().from(unit).where(eq(unit.serial, serial)))[0]!);

  return { ...created, userId, actor, run, ...master, release, pair, unitState };
}

export type Workshop = Awaited<ReturnType<typeof makeWorkshop>>;

export class TestStation {
  seq = 0;
  constructor(
    readonly workspaceId: string,
    readonly terminalId: string,
    readonly operatorId: string,
    readonly token: string,
  ) {}

  make(type: ScanType, code: string, over: Partial<IncomingScan> = {}): IncomingScan {
    this.seq += 1;
    return {
      id: randomUUID(),
      seq: this.seq,
      type,
      code,
      defectCode: null,
      operatorId: this.operatorId,
      occurredAt: new Date(),
      unattended: false,
      ...over,
    };
  }

  send(...scans: IncomingScan[]) {
    return receiveScans(this.workspaceId, this.terminalId, scans);
  }

  async scan(type: ScanType, code: string, over: Partial<IncomingScan> = {}) {
    const { answers } = await this.send(this.make(type, code, over));
    return answers[0]!;
  }
}

export async function startLine(workshop: Workshop, orderCode: string) {
  const [a1, a2, t1, t2] = await Promise.all([
    workshop.pair("A1"),
    workshop.pair("A2"),
    workshop.pair("T1"),
    workshop.pair("T2"),
  ]);
  for (const s of [a1, a2, t1, t2]) await s.scan("start_order", orderCode);
  await a1.scan("load_lot", "LED-A");
  await a2.scan("load_lot", "HSG-A");
  return { a1, a2, t1, t2 };
}

export const countRows = (tx: Tx, table: string, where = sql`true`) =>
  rows<{ n: number }>(tx, sql`select count(*)::int as n from ${sql.identifier(table)} where ${where}`).then(
    ([r]) => r!.n,
  );
