import type { Detail, RejectReason } from "@/domain/scan";

export type ScanType = "start_order" | "load_lot" | "pass" | "fail";
export type ScanOutcome = "accepted" | "rejected" | "held";

/** Refusals decided on the tablet itself, before anything is queued. */
export type LocalReason =
  | "still_queued"
  | "unknown_offline"
  | "wrong_order_offline"
  | "no_operator"
  | "scan_unit_first"
  | "finish_first"
  | "unreadable";

export type WireScan = {
  id: string;
  seq: number;
  type: ScanType;
  code: string;
  defectCode: string | null;
  operatorId: string | null;
  occurredAt: string;
  /** The operator was told "saved" and moved on, so a refusal could no longer be shown at the station. */
  unattended: boolean;
};

export type WireAnswer = {
  id: string;
  outcome: ScanOutcome;
  reason: RejectReason | null;
  detail: Detail;
  /** How the server judged it. A repeated scan gets its first answer, even if it was sent as unattended since. */
  unattended: boolean;
};
export type WireResult = { answers: WireAnswer[]; expectedSeq: number | null; lastSeq: number };

export type StationOrder = {
  code: string;
  itemCode: string;
  itemName: string;
  qty: number;
  completed: number;
  route: {
    seq: number;
    name: string;
    kind: "process" | "inspect";
    here: boolean;
    waiting: number;
    stations: string[];
  }[];
  materials: { itemCode: string; itemName: string }[];
};

export type StationState = {
  serverTime: string;
  lastSeq: number;
  workspace: { name: string; timezone: string; isDemo: boolean };
  line: { code: string; name: string };
  station: { code: string; name: string };
  currentOrder: string | null;
  orders: StationOrder[];
  loaded: {
    itemCode: string;
    lotCode: string;
    blocked: boolean;
    used: string;
    received: string;
    unit: string;
  }[];
  operators: { id: string; name: string; badge: string }[];
  defects: { code: string; name: string }[];
  doneThisShift: number;
  shiftEndsAt: string | null;
  /** Only in demo workshops, where nobody holds a printed label. */
  samples: SampleLabel[];
};

export type SampleLabel = { serial: string; kind: "ready" | "early" | "done" };
