"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { deviceName } from "@/domain/device-name";
import { symbolImage } from "@/print/symbol";
import { type ActionResult, change } from "@/server/actions";
import { env } from "@/server/env";
import { clock, code, id, optionalClock, text, whole } from "@/server/fields";
import {
  archiveLine,
  archiveStation,
  createPairingCode,
  deleteShift,
  pairThisDevice,
  revokeTerminal,
  saveLine,
  saveShift,
  saveStation,
} from "@/server/services/floor";
import { archiveDefectCode, saveDefectCode } from "@/server/services/master";
import { rememberTerminal } from "@/server/terminal-cookie";

type Done = Promise<ActionResult<void>>;

const lineInput = z.object({
  code: code(),
  name: text(60),
  shiftTarget: whole(1, 100_000),
  stallMinutes: whole(1, 240),
});

export async function storeLine(slug: string, lineId: string | null, raw: unknown): Done {
  return change("line.save", "floor.manage", slug, lineInput, raw, async ({ tx, actor, input }) => {
    await saveLine(tx, actor, lineId, input);
  });
}

export async function retireLine(slug: string, lineId: string): Done {
  return change("line.archive", "floor.manage", slug, id(), lineId, ({ tx, actor, input }) =>
    archiveLine(tx, actor, input),
  );
}

const stationInput = z.object({ lineId: id(), code: code(), name: text(60) });

export async function storeStation(slug: string, stationId: string | null, raw: unknown): Done {
  return change("station.save", "floor.manage", slug, stationInput, raw, async ({ tx, actor, input }) => {
    await saveStation(tx, actor, stationId, input);
  });
}

export async function retireStation(slug: string, stationId: string): Done {
  return change("station.archive", "floor.manage", slug, id(), stationId, ({ tx, actor, input }) =>
    archiveStation(tx, actor, input),
  );
}

const shiftInput = z
  .object({
    name: text(40),
    startMinute: clock(),
    endMinute: clock(),
    breakStartMinute: optionalClock(),
    breakMinutes: whole(0, 240),
  })
  .transform((shift) => (shift.breakStartMinute === null ? { ...shift, breakMinutes: 0 } : shift))
  .refine((shift) => shift.startMinute !== shift.endMinute, { path: ["endMinute"], error: "time" });

export async function storeShift(slug: string, shiftId: string | null, raw: unknown): Done {
  return change("shift.save", "floor.manage", slug, shiftInput, raw, ({ tx, actor, input }) =>
    saveShift(tx, actor, shiftId, input),
  );
}

export async function removeShift(slug: string, shiftId: string): Done {
  return change("shift.delete", "floor.manage", slug, id(), shiftId, ({ tx, actor, input }) =>
    deleteShift(tx, actor, input),
  );
}

export async function storeDefectCode(slug: string, defectId: string | null, raw: unknown): Done {
  const input = z.object({ code: code(), name: text(60) });
  return change("defect_code.save", "floor.manage", slug, input, raw, ({ tx, actor, input }) =>
    saveDefectCode(tx, actor, defectId, input),
  );
}

export async function retireDefectCode(slug: string, defectId: string): Done {
  return change("defect_code.archive", "floor.manage", slug, id(), defectId, ({ tx, actor, input }) =>
    archiveDefectCode(tx, actor, input),
  );
}

const targetInput = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("station"), stationId: z.uuid() }),
  z.object({ kind: z.literal("board"), lineId: z.uuid() }),
]);

/** Resolves with the address of the station screen in this browser. */
export async function connectHere(slug: string, target: unknown): Promise<ActionResult<string>> {
  const name = deviceName((await headers()).get("user-agent"));
  return change("terminal.pair", "devices.manage", slug, targetInput, target, async ({ tx, actor, input }) =>
    rememberTerminal(await pairThisDevice(tx, actor, input, name)),
  );
}

export async function requestCode(
  slug: string,
  target: unknown,
): Promise<ActionResult<{ code: string; expiresAt: string; symbol: string }>> {
  return change(
    "terminal.code",
    "devices.manage",
    slug,
    targetInput,
    target,
    async ({ tx, actor, input }) => {
      const { code, expiresAt } = await createPairingCode(tx, actor, input);
      const symbol = symbolImage("qr", new URL(`/pair#${code}`, env().APP_URL).href);
      return { code, expiresAt: expiresAt.toISOString(), symbol };
    },
  );
}

export async function disconnect(slug: string, terminalId: string): Done {
  return change("terminal.revoke", "devices.manage", slug, id(), terminalId, ({ tx, actor, input }) =>
    revokeTerminal(tx, actor, input),
  );
}
