import { asDevice } from "@/server/device";
import { log } from "@/server/log";
import { boardStream } from "@/server/realtime";
import { keepDemoRunning } from "@/server/services/demo";
import { markSeen } from "@/server/services/floor";

export async function GET(request: Request, { params }: RouteContext<"/t/[terminalId]/api/board">) {
  return asDevice((await params).terminalId, "board", "stream", async (device) =>
    boardStream(device.workspaceId, device.lineId, request.signal, () => {
      markSeen(device).catch((error) => log.error("board.seen", error));
      if (device.isDemo) keepDemoRunning(device.workspaceId, device.lineId);
    }),
  );
}
