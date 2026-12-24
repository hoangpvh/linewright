import "server-only";
import type { Tx } from "./db/client";
import { auditLog } from "./db/schema";

export type AuditAction =
  | "workspace.create"
  | "workspace.update"
  | "workspace.export"
  | "example.load"
  | "shift.save"
  | "shift.delete"
  | "line.save"
  | "line.archive"
  | "station.save"
  | "station.archive"
  | "item.save"
  | "item.archive"
  | "bom.activate"
  | "routing.activate"
  | "defect_code.save"
  | "defect_code.archive"
  | "lot.create"
  | "lot.block"
  | "lot.unblock"
  | "order.create"
  | "order.update"
  | "order.delete"
  | "order.release"
  | "order.close"
  | "unit.repair"
  | "unit.rework"
  | "unit.scrap"
  | "scan.handled"
  | "scan.dismissed"
  | "member.save"
  | "member.invite"
  | "member.join"
  | "member.leave"
  | "terminal.pair"
  | "terminal.revoke";

export type Actor = { workspaceId: string; memberId: string | null; memberName: string };

export async function record(
  tx: Tx,
  actor: Actor,
  action: AuditAction,
  subject: string,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await tx.insert(auditLog).values({ ...actor, action, subject, detail });
}
