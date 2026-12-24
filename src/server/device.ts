import "server-only";
import { withinLimit } from "./rate-limit";
import { authenticateDevice, type Device } from "./services/floor";
import { terminalToken } from "./terminal-cookie";

export async function currentDevice(terminalId: string): Promise<Device | null> {
  return authenticateDevice(terminalId, await terminalToken(terminalId));
}

const NO_STORE = { "cache-control": "no-store" };

/** Guards every request of a paired device. 401 tells the device that it was disconnected for good. */
export async function asDevice(
  terminalId: string,
  kind: Device["kind"],
  limit: "scan" | "terminalRead" | "stream",
  work: (device: Device) => Promise<Response | object>,
): Promise<Response> {
  const device = await currentDevice(terminalId);
  if (device?.kind !== kind) return new Response(null, { status: 401, headers: NO_STORE });
  if (!(await withinLimit(limit, terminalId))) return new Response(null, { status: 429, headers: NO_STORE });
  const answer = await work(device);
  return answer instanceof Response ? answer : Response.json(answer, { headers: NO_STORE });
}
