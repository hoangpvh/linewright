import "server-only";
import { currentShift, type ShiftWindow } from "@/domain/shift";
import type { Tx } from "../db/client";
import { shift, workspace } from "../db/schema";

export async function shiftNow(tx: Tx, now: Date): Promise<{ timezone: string; window: ShiftWindow | null }> {
  const [place] = await tx.select({ timezone: workspace.timezone }).from(workspace);
  const shifts = await tx.select().from(shift);
  const timezone = place!.timezone;
  return { timezone, window: currentShift(shifts, now, timezone) };
}
