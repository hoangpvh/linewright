import { after } from "next/server";
import { asDevice } from "@/server/device";
import { advanceDemo } from "@/server/services/demo";
import { stationState } from "@/server/services/station-state";

export async function GET(_request: Request, { params }: RouteContext<"/t/[terminalId]/api/state">) {
  return asDevice((await params).terminalId, "station", "terminalRead", async (device) => {
    const state = await stationState(device.workspaceId, device.terminalId);
    if (device.isDemo) after(() => advanceDemo(device.workspaceId, device.lineId));
    return state;
  });
}
