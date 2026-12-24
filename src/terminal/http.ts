import type { Detail, RejectReason } from "@/domain/scan";
import { DeviceRevoked, type Transport } from "./engine";
import type { LocalReason, StationState, WireResult, WireScan } from "./protocol";

const SEND_TIMEOUT_MS = 12_000;
const PEEK_TIMEOUT_MS = 1500;

export type Refusal = { reason: RejectReason | LocalReason; detail: Detail };

export class HttpTransport implements Transport {
  constructor(private readonly terminalId: string) {}

  send(scans: WireScan[]): Promise<WireResult> {
    return this.request("scans", SEND_TIMEOUT_MS, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(scans),
    });
  }

  state(): Promise<StationState> {
    return this.request("state", SEND_TIMEOUT_MS);
  }

  /** Only a courtesy: without an answer in time, the unit is judged when the result is sent. */
  async peek(serial: string): Promise<Refusal | null> {
    const path = `peek?serial=${encodeURIComponent(serial)}`;
    const answer = await this.request<{ refusal: Refusal | null }>(path, PEEK_TIMEOUT_MS).catch(() => null);
    return answer?.refusal ?? null;
  }

  private async request<T>(path: string, timeoutMs: number, init?: RequestInit): Promise<T> {
    const response = await fetch(`/t/${this.terminalId}/api/${path}`, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 401) throw new DeviceRevoked();
    if (!response.ok) throw new Error(`Server answered ${response.status}`);
    return (await response.json()) as T;
  }
}
