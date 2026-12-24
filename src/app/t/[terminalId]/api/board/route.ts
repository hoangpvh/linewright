import { inWorkspace } from "@/server/db/client";
import { asDevice } from "@/server/device";
import { boardStream } from "@/server/realtime";
import { keepDemoRunning } from "@/server/services/demo";
import { authenticateDevice, noteSeen } from "@/server/services/floor";
import { terminalToken } from "@/server/terminal-cookie";

export async function GET(request: Request, { params }: RouteContext<"/t/[terminalId]/api/board">) {
  const { terminalId } = await params;
  const token = await terminalToken(terminalId);
  return asDevice(terminalId, "board", "stream", async ({ workspaceId, lineId, isDemo }) =>
    boardStream(workspaceId, lineId, request.signal, async () => {
      if (!(await authenticateDevice(terminalId, token))) return false;
      await inWorkspace(workspaceId, (tx) => noteSeen(tx, terminalId));
      if (isDemo) keepDemoRunning(workspaceId, lineId);
      return true;
    }),
  );
}
