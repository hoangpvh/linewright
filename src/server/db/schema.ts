import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const now = () => timestamp({ withTimezone: true, mode: "date" });
const createdAt = () => now().notNull().defaultNow();
const id = () => uuid().notNull().default(sql`uuidv7()`);
const workspaceId = () =>
  uuid()
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

// ---------------------------------------------------------------- logins (Better Auth)

export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  isAnonymous: boolean().default(false),
  locale: text().notNull().default("en"),
  createdAt: createdAt(),
  updatedAt: createdAt(),
});

export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    expiresAt: now().notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: now(),
    refreshTokenExpiresAt: now(),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: now().notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.identifier)],
);

export const authRateLimit = pgTable("auth_rate_limit", {
  id: text().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint({ mode: "number" }).notNull(),
});

export const rateLimit = pgTable("rate_limit", {
  key: text().primaryKey(),
  windowStart: now().notNull(),
  hits: integer().notNull(),
});

// ---------------------------------------------------------------- workshop and people

export const workspace = pgTable("workspace", {
  id: uuid().primaryKey().default(sql`uuidv7()`),
  slug: text().notNull().unique(),
  name: text().notNull(),
  timezone: text().notNull(),
  isDemo: boolean().notNull().default(false),
  expiresAt: now(),
  createdAt: createdAt(),
});

export const roles = ["admin", "planner", "line_leader", "operator"] as const;
export type Role = (typeof roles)[number];

export const member = pgTable(
  "member",
  {
    id: id(),
    workspaceId: workspaceId(),
    userId: text().references(() => user.id, { onDelete: "set null" }),
    name: text().notNull(),
    role: text({ enum: roles }).notNull(),
    badgeCode: text().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.badgeCode),
    unique().on(t.workspaceId, t.userId),
    index().on(t.userId),
    check("member_role", sql`${t.role} in ('admin','planner','line_leader','operator')`),
  ],
);

export const invite = pgTable(
  "invite",
  {
    id: id(),
    workspaceId: workspaceId(),
    memberId: uuid().notNull(),
    tokenHash: text().notNull().unique(),
    expiresAt: now().notNull(),
    acceptedAt: now(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    foreignKey({
      columns: [t.workspaceId, t.memberId],
      foreignColumns: [member.workspaceId, member.id],
    }).onDelete("cascade"),
  ],
);

// ---------------------------------------------------------------- master data

export const shift = pgTable(
  "shift",
  {
    id: id(),
    workspaceId: workspaceId(),
    name: text().notNull(),
    startMinute: integer().notNull(),
    endMinute: integer().notNull(),
    breakStartMinute: integer(),
    breakMinutes: integer().notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.name),
    check(
      "shift_minutes",
      sql`${t.startMinute} between 0 and 1439 and ${t.endMinute} between 0 and 1439 and ${t.startMinute} <> ${t.endMinute}`,
    ),
    check("shift_break", sql`${t.breakMinutes} between 0 and 240`),
  ],
);

export const line = pgTable(
  "line",
  {
    id: id(),
    workspaceId: workspaceId(),
    code: text().notNull(),
    name: text().notNull(),
    shiftTarget: integer().notNull(),
    stallMinutes: integer().notNull().default(10),
    archivedAt: now(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.code),
    check("line_target", sql`${t.shiftTarget} between 0 and 1000000`),
    check("line_stall", sql`${t.stallMinutes} between 1 and 240`),
  ],
);

export const station = pgTable(
  "station",
  {
    id: id(),
    workspaceId: workspaceId(),
    lineId: uuid().notNull(),
    code: text().notNull(),
    name: text().notNull(),
    currentOrderId: uuid(),
    archivedAt: now(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.code),
    index().on(t.lineId),
    foreignKey({ columns: [t.workspaceId, t.lineId], foreignColumns: [line.workspaceId, line.id] }),
  ],
);

export const itemKinds = ["product", "subassembly", "material"] as const;
export type ItemKind = (typeof itemKinds)[number];

export const item = pgTable(
  "item",
  {
    id: id(),
    workspaceId: workspaceId(),
    code: text().notNull(),
    name: text().notNull(),
    kind: text({ enum: itemKinds }).notNull(),
    unit: text().notNull().default("pcs"),
    roundingStep: numeric({ precision: 12, scale: 4 }).notNull().default("1"),
    reworkLimit: integer().notNull().default(3),
    archivedAt: now(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.code),
    check("item_kind", sql`${t.kind} in ('product','subassembly','material')`),
    check("item_rounding", sql`${t.roundingStep} > 0`),
    check("item_rework", sql`${t.reworkLimit} between 0 and 20`),
  ],
);

export const revisionStatuses = ["active", "retired"] as const;

export const bom = pgTable(
  "bom",
  {
    id: id(),
    workspaceId: workspaceId(),
    itemId: uuid().notNull(),
    version: integer().notNull(),
    status: text({ enum: revisionStatuses }).notNull().default("active"),
    createdAt: createdAt(),
    createdBy: uuid(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.itemId, t.version),
    uniqueIndex("bom_one_active").on(t.itemId).where(sql`${t.status} = 'active'`),
    foreignKey({ columns: [t.workspaceId, t.itemId], foreignColumns: [item.workspaceId, item.id] }),
  ],
);

export const bomLine = pgTable(
  "bom_line",
  {
    id: id(),
    workspaceId: workspaceId(),
    bomId: uuid().notNull(),
    componentId: uuid().notNull(),
    qtyPer: numeric({ precision: 14, scale: 6 }).notNull(),
    scrapPct: numeric({ precision: 6, scale: 3 }).notNull().default("0"),
    position: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.bomId, t.componentId),
    foreignKey({ columns: [t.workspaceId, t.bomId], foreignColumns: [bom.workspaceId, bom.id] }).onDelete(
      "cascade",
    ),
    foreignKey({ columns: [t.workspaceId, t.componentId], foreignColumns: [item.workspaceId, item.id] }),
    check("bom_line_qty", sql`${t.qtyPer} > 0`),
    check("bom_line_scrap", sql`${t.scrapPct} >= 0 and ${t.scrapPct} < 100`),
  ],
);

export const stepKinds = ["process", "inspect"] as const;
export type StepKind = (typeof stepKinds)[number];

export const routing = pgTable(
  "routing",
  {
    id: id(),
    workspaceId: workspaceId(),
    itemId: uuid().notNull(),
    lineId: uuid().notNull(),
    version: integer().notNull(),
    status: text({ enum: revisionStatuses }).notNull().default("active"),
    createdAt: createdAt(),
    createdBy: uuid(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.itemId, t.lineId, t.version),
    uniqueIndex("routing_one_active").on(t.itemId, t.lineId).where(sql`${t.status} = 'active'`),
    foreignKey({ columns: [t.workspaceId, t.itemId], foreignColumns: [item.workspaceId, item.id] }),
    foreignKey({ columns: [t.workspaceId, t.lineId], foreignColumns: [line.workspaceId, line.id] }),
  ],
);

export const routingStep = pgTable(
  "routing_step",
  {
    id: id(),
    workspaceId: workspaceId(),
    routingId: uuid().notNull(),
    seq: integer().notNull(),
    name: text().notNull(),
    kind: text({ enum: stepKinds }).notNull(),
    cycleSeconds: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.routingId, t.seq),
    foreignKey({
      columns: [t.workspaceId, t.routingId],
      foreignColumns: [routing.workspaceId, routing.id],
    }).onDelete("cascade"),
    check("routing_step_cycle", sql`${t.cycleSeconds} between 1 and 86400`),
  ],
);

export const routingStepStation = pgTable(
  "routing_step_station",
  {
    workspaceId: workspaceId(),
    stepId: uuid().notNull(),
    stationId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.stepId, t.stationId] }),
    foreignKey({
      columns: [t.workspaceId, t.stepId],
      foreignColumns: [routingStep.workspaceId, routingStep.id],
    }).onDelete("cascade"),
    foreignKey({ columns: [t.workspaceId, t.stationId], foreignColumns: [station.workspaceId, station.id] }),
  ],
);

export const routingStepMaterial = pgTable(
  "routing_step_material",
  {
    workspaceId: workspaceId(),
    stepId: uuid().notNull(),
    itemId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.stepId, t.itemId] }),
    foreignKey({
      columns: [t.workspaceId, t.stepId],
      foreignColumns: [routingStep.workspaceId, routingStep.id],
    }).onDelete("cascade"),
    foreignKey({ columns: [t.workspaceId, t.itemId], foreignColumns: [item.workspaceId, item.id] }),
  ],
);

export const defectCode = pgTable(
  "defect_code",
  {
    id: id(),
    workspaceId: workspaceId(),
    code: text().notNull(),
    name: text().notNull(),
    archivedAt: now(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.code),
  ],
);

export const lot = pgTable(
  "lot",
  {
    id: id(),
    workspaceId: workspaceId(),
    itemId: uuid().notNull(),
    code: text().notNull(),
    supplier: text().notNull().default(""),
    qtyReceived: numeric({ precision: 14, scale: 4 }).notNull(),
    blockedAt: now(),
    blockReason: text(),
    receivedAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.code),
    index().on(t.itemId),
    foreignKey({ columns: [t.workspaceId, t.itemId], foreignColumns: [item.workspaceId, item.id] }),
    check("lot_qty", sql`${t.qtyReceived} > 0`),
  ],
);

// ---------------------------------------------------------------- work orders (frozen on release)

export const orderStatuses = ["draft", "released", "completed", "closed"] as const;
export type OrderStatus = (typeof orderStatuses)[number];

export const workOrder = pgTable(
  "work_order",
  {
    id: id(),
    workspaceId: workspaceId(),
    code: text().notNull(),
    itemId: uuid().notNull(),
    lineId: uuid().notNull(),
    qty: integer().notNull(),
    dueDate: text().notNull(),
    status: text({ enum: orderStatuses }).notNull().default("draft"),
    bomVersion: integer(),
    routingVersion: integer(),
    reworkLimit: integer(),
    createdBy: uuid(),
    releasedBy: uuid(),
    createdAt: createdAt(),
    releasedAt: now(),
    completedAt: now(),
    closedAt: now(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.code),
    index().on(t.workspaceId, t.lineId, t.status),
    foreignKey({ columns: [t.workspaceId, t.itemId], foreignColumns: [item.workspaceId, item.id] }),
    foreignKey({ columns: [t.workspaceId, t.lineId], foreignColumns: [line.workspaceId, line.id] }),
    check("work_order_qty", sql`${t.qty} between 1 and 5000`),
    check("work_order_status", sql`${t.status} in ('draft','released','completed','closed')`),
    check("work_order_due", sql`${t.dueDate} ~ '^\\d{4}-\\d{2}-\\d{2}$'`),
  ],
);

export const workOrderMaterial = pgTable(
  "work_order_material",
  {
    id: id(),
    workspaceId: workspaceId(),
    workOrderId: uuid().notNull(),
    itemId: uuid().notNull(),
    itemCode: text().notNull(),
    itemName: text().notNull(),
    unit: text().notNull(),
    qtyPerUnit: numeric({ precision: 20, scale: 6 }).notNull(),
    qtyRequired: numeric({ precision: 20, scale: 4 }).notNull(),
    stepSeq: integer(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workOrderId, t.itemId),
    foreignKey({
      columns: [t.workspaceId, t.workOrderId],
      foreignColumns: [workOrder.workspaceId, workOrder.id],
    }).onDelete("cascade"),
    foreignKey({ columns: [t.workspaceId, t.itemId], foreignColumns: [item.workspaceId, item.id] }),
  ],
);

export const workOrderStep = pgTable(
  "work_order_step",
  {
    workspaceId: workspaceId(),
    workOrderId: uuid().notNull(),
    seq: integer().notNull(),
    name: text().notNull(),
    kind: text({ enum: stepKinds }).notNull(),
    cycleSeconds: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workOrderId, t.seq] }),
    foreignKey({
      columns: [t.workspaceId, t.workOrderId],
      foreignColumns: [workOrder.workspaceId, workOrder.id],
    }).onDelete("cascade"),
  ],
);

export const workOrderStepStation = pgTable(
  "work_order_step_station",
  {
    workspaceId: workspaceId(),
    workOrderId: uuid().notNull(),
    seq: integer().notNull(),
    stationId: uuid().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.workOrderId, t.seq, t.stationId] }),
    index().on(t.stationId),
    foreignKey({
      columns: [t.workOrderId, t.seq],
      foreignColumns: [workOrderStep.workOrderId, workOrderStep.seq],
    }).onDelete("cascade"),
    foreignKey({ columns: [t.workspaceId, t.stationId], foreignColumns: [station.workspaceId, station.id] }),
  ],
);

// ---------------------------------------------------------------- execution

export const unitStatuses = [
  "waiting",
  "in_process",
  "in_repair",
  "completed",
  "scrapped",
  "voided",
] as const;
export type UnitStatus = (typeof unitStatuses)[number];

export const unit = pgTable(
  "unit",
  {
    id: id(),
    workspaceId: workspaceId(),
    workOrderId: uuid().notNull(),
    lineId: uuid().notNull(),
    number: integer().notNull(),
    serial: text().notNull(),
    status: text({ enum: unitStatuses }).notNull().default("waiting"),
    nextSeq: integer(),
    reworkCount: integer().notNull().default(0),
    hadDefect: boolean().notNull().default(false),
    startedAt: now(),
    finishedAt: now(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.workspaceId, t.serial),
    unique().on(t.workOrderId, t.number),
    index("unit_finished").on(t.lineId, t.finishedAt),
    index("unit_wip").on(t.workOrderId, t.status, t.nextSeq),
    foreignKey({
      columns: [t.workspaceId, t.workOrderId],
      foreignColumns: [workOrder.workspaceId, workOrder.id],
    }),
    foreignKey({ columns: [t.workspaceId, t.lineId], foreignColumns: [line.workspaceId, line.id] }),
    check(
      "unit_state",
      sql`case ${t.status}
        when 'waiting' then ${t.nextSeq} is not null and ${t.finishedAt} is null
        when 'in_process' then ${t.nextSeq} is not null and ${t.finishedAt} is null
        when 'in_repair' then ${t.finishedAt} is null
        else ${t.nextSeq} is null and ${t.finishedAt} is not null
      end`,
    ),
  ],
);

export const terminalKinds = ["station", "board"] as const;

export const terminal = pgTable(
  "terminal",
  {
    id: id(),
    workspaceId: workspaceId(),
    kind: text({ enum: terminalKinds }).notNull(),
    lineId: uuid().notNull(),
    stationId: uuid(),
    name: text().notNull(),
    tokenHash: text().notNull(),
    lastSeq: bigint({ mode: "number" }).notNull().default(0),
    lastSeenAt: now(),
    pairedBy: uuid(),
    createdAt: createdAt(),
    revokedAt: now(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    index().on(t.stationId),
    foreignKey({ columns: [t.workspaceId, t.lineId], foreignColumns: [line.workspaceId, line.id] }),
    foreignKey({ columns: [t.workspaceId, t.stationId], foreignColumns: [station.workspaceId, station.id] }),
    check("terminal_station", sql`(${t.kind} = 'station') = (${t.stationId} is not null)`),
  ],
);

export const pairingCode = pgTable(
  "pairing_code",
  {
    id: id(),
    workspaceId: workspaceId(),
    kind: text({ enum: terminalKinds }).notNull(),
    lineId: uuid().notNull(),
    stationId: uuid(),
    codeHash: text().notNull().unique(),
    createdBy: uuid(),
    expiresAt: now().notNull(),
    usedAt: now(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    foreignKey({ columns: [t.workspaceId, t.lineId], foreignColumns: [line.workspaceId, line.id] }).onDelete(
      "cascade",
    ),
  ],
);

export const stationLot = pgTable(
  "station_lot",
  {
    workspaceId: workspaceId(),
    stationId: uuid().notNull(),
    itemId: uuid().notNull(),
    lotId: uuid().notNull(),
    loadedAt: now().notNull(),
    loadedBy: uuid(),
  },
  (t) => [
    primaryKey({ columns: [t.stationId, t.itemId] }),
    foreignKey({ columns: [t.workspaceId, t.stationId], foreignColumns: [station.workspaceId, station.id] }),
    foreignKey({ columns: [t.workspaceId, t.itemId], foreignColumns: [item.workspaceId, item.id] }),
    foreignKey({ columns: [t.workspaceId, t.lotId], foreignColumns: [lot.workspaceId, lot.id] }),
  ],
);

export const scanTypes = ["start_order", "load_lot", "pass", "fail"] as const;
export const scanOutcomes = ["accepted", "rejected", "held"] as const;

export const scanEvent = pgTable(
  "scan_event",
  {
    id: uuid().notNull(),
    workspaceId: workspaceId(),
    terminalId: uuid().notNull(),
    seq: bigint({ mode: "number" }).notNull(),
    type: text({ enum: scanTypes }).notNull(),
    lineId: uuid().notNull(),
    stationId: uuid().notNull(),
    operatorId: uuid(),
    unitId: uuid(),
    code: text().notNull(),
    defectCode: text(),
    /** The operator had been told "saved" and moved on before the server answered. */
    unattended: boolean().notNull(),
    occurredAt: now().notNull(),
    receivedAt: createdAt(),
    outcome: text({ enum: scanOutcomes }).notNull(),
    reason: text(),
    detail: jsonb().$type<Record<string, string | number | null>>().notNull().default({}),
    lots: jsonb().$type<{ itemId: string; lotId: string }[]>(),
    settledAt: now(),
    handledAt: now(),
    handledBy: uuid(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique().on(t.terminalId, t.seq),
    index("scan_event_unit").on(t.unitId),
    index("scan_event_held").on(t.unitId, t.occurredAt).where(sql`${t.outcome} = 'held'`),
    index("scan_event_attention")
      .on(t.workspaceId, t.receivedAt)
      .where(sql`${t.outcome} <> 'accepted' and ${t.handledAt} is null`),
    index().on(t.lineId, t.occurredAt),
    foreignKey({
      columns: [t.workspaceId, t.terminalId],
      foreignColumns: [terminal.workspaceId, terminal.id],
    }),
    foreignKey({ columns: [t.workspaceId, t.unitId], foreignColumns: [unit.workspaceId, unit.id] }),
    foreignKey({ columns: [t.workspaceId, t.stationId], foreignColumns: [station.workspaceId, station.id] }),
  ],
);

export const unitEventKinds = ["pass", "fail", "rework", "scrap", "void"] as const;

export const unitEvent = pgTable(
  "unit_event",
  {
    id: id(),
    workspaceId: workspaceId(),
    unitId: uuid().notNull(),
    workOrderId: uuid().notNull(),
    lineId: uuid().notNull(),
    kind: text({ enum: unitEventKinds }).notNull(),
    stepSeq: integer(),
    stationId: uuid(),
    attempt: integer(),
    memberId: uuid(),
    scanEventId: uuid().unique(),
    note: text(),
    at: now().notNull(),
    // now() is when the transaction began, which can be before it got its turn to change the unit.
    recordedAt: now().notNull().default(sql`clock_timestamp()`),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    unique().on(t.workspaceId, t.id),
    unique("unit_event_once").on(t.unitId, t.stepSeq, t.attempt),
    index("unit_event_history").on(t.unitId, t.at),
    index("unit_event_line").on(t.lineId, t.at),
    index("unit_event_station").on(t.stationId, t.at),
    foreignKey({ columns: [t.workspaceId, t.unitId], foreignColumns: [unit.workspaceId, unit.id] }),
    foreignKey({ columns: [t.workspaceId, t.memberId], foreignColumns: [member.workspaceId, member.id] }),
    foreignKey({ columns: [t.workspaceId, t.stationId], foreignColumns: [station.workspaceId, station.id] }),
  ],
);

export const defectResolutions = ["open", "reworked", "scrapped"] as const;

export const defect = pgTable(
  "defect",
  {
    id: id(),
    workspaceId: workspaceId(),
    unitId: uuid().notNull(),
    lineId: uuid().notNull(),
    defectCodeId: uuid().notNull(),
    unitEventId: uuid().notNull(),
    stepSeq: integer(),
    foundAt: now().notNull(),
    resolution: text({ enum: defectResolutions }).notNull().default("open"),
    cause: text(),
    returnSeq: integer(),
    resolvedBy: uuid(),
    resolvedAt: now(),
  },
  (t) => [
    primaryKey({ columns: [t.id] }),
    index("defect_line").on(t.lineId, t.foundAt),
    index().on(t.unitId),
    uniqueIndex("defect_one_open").on(t.unitId).where(sql`${t.resolution} = 'open'`),
    foreignKey({ columns: [t.workspaceId, t.unitId], foreignColumns: [unit.workspaceId, unit.id] }),
    foreignKey({
      columns: [t.workspaceId, t.defectCodeId],
      foreignColumns: [defectCode.workspaceId, defectCode.id],
    }),
    foreignKey({
      columns: [t.workspaceId, t.unitEventId],
      foreignColumns: [unitEvent.workspaceId, unitEvent.id],
    }),
  ],
);

export const unitMaterial = pgTable(
  "unit_material",
  {
    workspaceId: workspaceId(),
    unitId: uuid().notNull(),
    lotId: uuid().notNull(),
    itemId: uuid().notNull(),
    stepSeq: integer().notNull(),
    stationId: uuid().notNull(),
    qty: numeric({ precision: 20, scale: 6 }).notNull(),
    at: now().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.unitId, t.lotId, t.stepSeq] }),
    index().on(t.lotId),
    foreignKey({ columns: [t.workspaceId, t.unitId], foreignColumns: [unit.workspaceId, unit.id] }),
    foreignKey({ columns: [t.workspaceId, t.lotId], foreignColumns: [lot.workspaceId, lot.id] }),
    foreignKey({ columns: [t.workspaceId, t.stationId], foreignColumns: [station.workspaceId, station.id] }),
  ],
);

// ---------------------------------------------------------------- trust

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    workspaceId: workspaceId(),
    memberId: uuid(),
    action: text().notNull(),
    subject: text().notNull(),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    at: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.id] }), index().on(t.workspaceId, t.at)],
);
