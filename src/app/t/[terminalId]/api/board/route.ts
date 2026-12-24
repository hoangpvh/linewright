import { inWorkspace } from "@/server/db/client";
import { asDevice } from "@/server/device";
import { log } from "@/server/log";
import { boardStream } from "@/server/realtime";
import { keepDemoRunning } from "@/server/services/demo";
import { noteSeen } from "@/server/services/floor";

export async function GET(request: Request, { params }: RouteContext<"/t/[terminalId]/api/board">) {
  return asDevice((await params).terminalId, "board", "stream", async (device) =>
    boardStream(device.workspaceId, device.lineId, request.signal, () => {
      inWorkspace(device.workspaceId, (tx) => noteSeen(tx, device.terminalId)).catch((error) =>
        log.error("board.seen", error),
      );
      if (device.isDemo) keepDemoRunning(device.workspaceId, device.lineId);
    }),
  );
}
