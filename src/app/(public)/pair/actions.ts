"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { deviceName } from "@/domain/device-name";
import { type ActionResult, answer, parseInput } from "@/server/actions";
import { Refusal } from "@/server/errors";
import { clientIp, enforceLimit } from "@/server/rate-limit";
import { pairWithCode } from "@/server/services/floor";
import { rememberTerminal } from "@/server/terminal-cookie";

const input = z.object({
  code: z
    .string()
    .transform((typed) => typed.toUpperCase().replace(/[^A-Z0-9]/g, ""))
    .pipe(z.string().min(1, "required").max(20, "too_long")),
});

/** Resolves with the address of the screen that this device now is. */
export async function pairDevice(raw: unknown): Promise<ActionResult<string>> {
  return answer("terminal.pair", async () => {
    const { code } = await parseInput(input, raw);
    const requestHeaders = await headers();
    await enforceLimit("pair", clientIp(requestHeaders));
    const device = await pairWithCode(code, deviceName(requestHeaders.get("user-agent")));
    if (!device) throw new Refusal("pairing_code_wrong", {}, "code");
    return rememberTerminal(device);
  });
}
