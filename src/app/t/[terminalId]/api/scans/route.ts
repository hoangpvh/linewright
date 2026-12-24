import { z } from "zod";
import { scanTypes } from "@/server/db/schema";
import { asDevice } from "@/server/device";
import { receiveScans } from "@/server/services/scanning";

const MAX_BODY = 64 * 1024;

const scans = z
  .array(
    z.object({
      id: z.uuid(),
      seq: z.int().positive(),
      type: z.enum(scanTypes),
      code: z.string().min(1).max(60),
      defectCode: z.string().max(32).nullable(),
      operatorId: z.uuid().nullable(),
      occurredAt: z.iso.datetime().transform((at) => new Date(at)),
      unattended: z.boolean(),
    }),
  )
  .min(1)
  .max(50);

export async function POST(request: Request, { params }: RouteContext<"/t/[terminalId]/api/scans">) {
  return asDevice((await params).terminalId, "station", "scan", async (device) => {
    const body = await request.text();
    const parsed = body.length <= MAX_BODY ? scans.safeParse(json(body)) : null;
    if (!parsed?.success) return new Response(null, { status: 400 });
    return receiveScans(device.workspaceId, device.terminalId, parsed.data);
  });
}

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
