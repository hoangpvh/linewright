import { inWorkspace } from "@/server/db/client";
import { asDevice } from "@/server/device";
import { authenticateDevice, noteSeen } from "@/server/services/floor";
import { terminalToken } from "@/server/terminal-cookie";
import { watchLine } from "@/server/watch-line";

export const maxDuration = 300;

export async function GET(request: Request, { params }: RouteContext<"/t/[terminalId]/api/board">) {
  const { terminalId } = await params;
  const token = await terminalToken(terminalId);
  return asDevice(terminalId, "board", "stream", (device) =>
    watchLine(device, terminalId, request.signal, async () => {
      if (!(await authenticateDevice(terminalId, token))) return false;
      await inWorkspace(device.workspaceId, (tx) => noteSeen(tx, terminalId));
      return true;
    }),
  );
}
