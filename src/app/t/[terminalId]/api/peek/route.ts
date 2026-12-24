import { normalizeCode } from "@/domain/codes";
import { asDevice } from "@/server/device";
import { peekUnit } from "@/server/services/scanning";

export async function GET(request: Request, { params }: RouteContext<"/t/[terminalId]/api/peek">) {
  return asDevice((await params).terminalId, "station", "terminalRead", async (device) => {
    const serial = normalizeCode(new URL(request.url).searchParams.get("serial") ?? "").slice(0, 60);
    return { refusal: await peekUnit(device.workspaceId, device.terminalId, serial) };
  });
}
