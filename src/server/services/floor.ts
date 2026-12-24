import "server-only";
import { and, count, eq, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { Shift } from "@/domain/shift";
import { type Actor, record } from "../audit";
import { db, inWorkspace, rows, type Tx } from "../db/client";
import { line, pairingCode, shift, station, terminal, workspace } from "../db/schema";
import { Refusal } from "../errors";
import { hashToken, matchesHash, randomToken, typedCode } from "../secrets";

export type LineInput = { code: string; name: string; shiftTarget: number; stallMinutes: number };

export async function saveLine(tx: Tx, actor: Actor, id: string | null, input: LineInput): Promise<string> {
  const [clash] = await tx
    .select({ id: line.id })
    .from(line)
    .where(and(eq(line.code, input.code), id ? ne(line.id, id) : undefined));
  if (clash) throw new Refusal("code_taken", { code: input.code }, "code");
  const [saved] = id
    ? await tx.update(line).set(input).where(eq(line.id, id)).returning({ id: line.id })
    : await tx
        .insert(line)
        .values({ workspaceId: actor.workspaceId, ...input })
        .returning({ id: line.id });
  if (!saved) throw new Refusal("not_found");
  await record(tx, actor, "line.save", input.code, input);
  return saved.id;
}

export async function archiveLine(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [open] = await rows<{ code: string }>(
    tx,
    sql`
    select code from work_order where line_id = ${id} and status in ('draft', 'released') limit 1`,
  );
  if (open) throw new Refusal("line_in_use", { order: open.code });
  const [archived] = await tx.update(line).set({ archivedAt: new Date() }).where(eq(line.id, id)).returning();
  if (!archived) throw new Refusal("not_found");
  await tx
    .update(station)
    .set({ archivedAt: new Date() })
    .where(and(eq(station.lineId, id), isNull(station.archivedAt)));
  await tx
    .update(terminal)
    .set({ revokedAt: new Date() })
    .where(and(eq(terminal.lineId, id), isNull(terminal.revokedAt)));
  await record(tx, actor, "line.archive", archived.code);
}

export async function saveStation(
  tx: Tx,
  actor: Actor,
  id: string | null,
  input: { lineId: string; code: string; name: string },
) {
  const [clash] = await tx
    .select({ id: station.id })
    .from(station)
    .where(and(eq(station.code, input.code), id ? ne(station.id, id) : undefined));
  if (clash) throw new Refusal("code_taken", { code: input.code }, "code");
  const { lineId, code, name } = input;
  const [parent] = await tx
    .select()
    .from(line)
    .where(and(eq(line.id, lineId), isNull(line.archivedAt)));
  if (!parent) throw new Refusal("not_found");
  const [saved] = id
    ? await tx
        .update(station)
        .set({ code, name })
        .where(and(eq(station.id, id), eq(station.lineId, lineId)))
        .returning({ id: station.id })
    : await tx
        .insert(station)
        .values({ workspaceId: actor.workspaceId, lineId, code, name })
        .returning({ id: station.id });
  if (!saved) throw new Refusal("not_found");
  await record(tx, actor, "station.save", code, { line: parent.code, name });
  return saved.id;
}

export async function archiveStation(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [busy] = await rows<{ code: string }>(
    tx,
    sql`
    select o.code from work_order o join work_order_step_station s on s.work_order_id = o.id
    where s.station_id = ${id} and o.status = 'released' limit 1`,
  );
  if (busy) throw new Refusal("station_in_use", { order: busy.code });
  const [archived] = await tx
    .update(station)
    .set({ archivedAt: new Date() })
    .where(eq(station.id, id))
    .returning();
  if (!archived) throw new Refusal("not_found");
  await tx
    .update(terminal)
    .set({ revokedAt: new Date() })
    .where(and(eq(terminal.stationId, id), isNull(terminal.revokedAt)));
  await record(tx, actor, "station.archive", archived.code);
}

export function listShifts(tx: Tx): Promise<Shift[]> {
  return tx.select().from(shift).orderBy(shift.startMinute, shift.name);
}

export type ShiftInput = {
  name: string;
  startMinute: number;
  endMinute: number;
  breakStartMinute: number | null;
  breakMinutes: number;
};

export async function saveShift(tx: Tx, actor: Actor, id: string | null, input: ShiftInput): Promise<void> {
  const [clash] = await tx
    .select({ id: shift.id })
    .from(shift)
    .where(and(eq(shift.name, input.name), id ? ne(shift.id, id) : undefined));
  if (clash) throw new Refusal("name_taken", { name: input.name }, "name");
  const saved = id
    ? await tx.update(shift).set(input).where(eq(shift.id, id)).returning()
    : await tx
        .insert(shift)
        .values({ workspaceId: actor.workspaceId, ...input })
        .returning();
  if (!saved.length) throw new Refusal("not_found");
  await record(tx, actor, "shift.save", input.name, input);
}

export async function deleteShift(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [total] = await tx.select({ n: count() }).from(shift);
  if ((total?.n ?? 0) <= 1) throw new Refusal("last_shift");
  const [removed] = await tx.delete(shift).where(eq(shift.id, id)).returning();
  if (!removed) throw new Refusal("not_found");
  await record(tx, actor, "shift.delete", removed.name);
}

// ---------------------------------------------------------------- devices

export type DeviceTarget = { kind: "station"; stationId: string } | { kind: "board"; lineId: string };

const PAIRING_MINUTES = 10;

async function resolveTarget(tx: Tx, target: DeviceTarget) {
  if (target.kind === "board") {
    const [found] = await tx
      .select()
      .from(line)
      .where(and(eq(line.id, target.lineId), isNull(line.archivedAt)));
    if (!found) throw new Refusal("not_found");
    return { lineId: found.id, stationId: null, label: found.code };
  }
  const [found] = await tx
    .select()
    .from(station)
    .where(and(eq(station.id, target.stationId), isNull(station.archivedAt)));
  if (!found) throw new Refusal("not_found");
  return { lineId: found.lineId, stationId: found.id, label: found.code };
}

export async function createPairingCode(
  tx: Tx,
  actor: Actor,
  target: DeviceTarget,
): Promise<{ code: string; expiresAt: Date }> {
  const { lineId, stationId } = await resolveTarget(tx, target);
  const code = typedCode(8);
  const expiresAt = new Date(Date.now() + PAIRING_MINUTES * 60_000);
  await tx.insert(pairingCode).values({
    workspaceId: actor.workspaceId,
    kind: target.kind,
    lineId,
    stationId,
    codeHash: hashToken(code),
    createdBy: actor.memberId,
    expiresAt,
  });
  return { code, expiresAt };
}

export type PairedDevice = { terminalId: string; kind: "station" | "board"; token: string };

async function createTerminal(
  tx: Tx,
  workspaceId: string,
  target: { kind: "station" | "board"; lineId: string; stationId: string | null },
  name: string,
  pairedBy: string | null,
): Promise<PairedDevice> {
  const secret = randomToken();
  const [created] = await tx
    .insert(terminal)
    .values({ workspaceId, ...target, name, tokenHash: hashToken(secret), pairedBy, lastSeenAt: new Date() })
    .returning({ id: terminal.id });
  return { terminalId: created!.id, kind: target.kind, token: `${workspaceId}.${secret}` };
}

export async function pairThisDevice(
  tx: Tx,
  actor: Actor,
  target: DeviceTarget,
  deviceName: string,
): Promise<PairedDevice> {
  const { lineId, stationId, label } = await resolveTarget(tx, target);
  const device = await createTerminal(
    tx,
    actor.workspaceId,
    { kind: target.kind, lineId, stationId },
    deviceName,
    actor.memberId,
  );
  await record(tx, actor, "terminal.pair", label, { device: deviceName });
  return device;
}

export async function pairWithCode(code: string, deviceName: string): Promise<PairedDevice | null> {
  const claimed = await db().execute(sql`select * from app.claim_pairing_code(${hashToken(code)})`);
  const target = claimed.rows[0] as
    | {
        workspace_id: string;
        kind: "station" | "board";
        line_id: string;
        station_id: string | null;
        created_by: string | null;
      }
    | undefined;
  if (!target) return null;
  return inWorkspace(target.workspace_id, async (tx) => {
    const device = await createTerminal(
      tx,
      target.workspace_id,
      { kind: target.kind, lineId: target.line_id, stationId: target.station_id },
      deviceName,
      target.created_by,
    );
    const [label] = await rows<{ code: string }>(
      tx,
      sql`select coalesce(s.code, l.code) as code from line l left join station s on s.id = ${target.station_id} where l.id = ${target.line_id}`,
    );
    await record(
      tx,
      { workspaceId: target.workspace_id, memberId: target.created_by },
      "terminal.pair",
      label?.code ?? "",
      { device: deviceName },
    );
    return device;
  });
}

export async function revokeTerminal(tx: Tx, actor: Actor, id: string): Promise<void> {
  const [revoked] = await tx
    .update(terminal)
    .set({ revokedAt: new Date() })
    .where(and(eq(terminal.id, id), isNull(terminal.revokedAt)))
    .returning();
  if (!revoked) throw new Refusal("not_found");
  await record(tx, actor, "terminal.revoke", revoked.name);
}

export type Device = {
  workspaceId: string;
  terminalId: string;
  kind: "station" | "board";
  lineId: string;
  stationId: string | null;
  isDemo: boolean;
};

/** The token names its workshop, so the lookup itself already runs behind row-level security. */
export async function authenticateDevice(
  terminalId: string,
  token: string | undefined,
): Promise<Device | null> {
  const [workspaceId, secret] = token?.split(".", 2) ?? [];
  if (!workspaceId || !secret || !/^[0-9a-f-]{36}$/.test(workspaceId) || !/^[0-9a-f-]{36}$/.test(terminalId))
    return null;
  const [found] = await inWorkspace(workspaceId, (tx) =>
    tx
      .select({ device: terminal, isDemo: workspace.isDemo })
      .from(terminal)
      .innerJoin(workspace, eq(workspace.id, terminal.workspaceId))
      .where(and(eq(terminal.id, terminalId), isNull(terminal.revokedAt))),
  );
  if (!found || !matchesHash(secret, found.device.tokenHash)) return null;
  const { kind, lineId, stationId } = found.device;
  return { workspaceId, terminalId, kind, lineId, stationId, isDemo: found.isDemo };
}

const SEEN_EVERY_MS = 10_000;

/** Scans lock the row of their terminal, so this writes to it only when the board would notice. */
export async function noteSeen(tx: Tx, terminalId: string, now = new Date()): Promise<void> {
  const due = new Date(now.getTime() - SEEN_EVERY_MS);
  await tx
    .update(terminal)
    .set({ lastSeenAt: now })
    .where(and(eq(terminal.id, terminalId), or(isNull(terminal.lastSeenAt), lt(terminal.lastSeenAt, due))));
}
