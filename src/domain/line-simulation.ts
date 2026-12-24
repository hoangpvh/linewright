import type { StepKind } from "@/server/db/schema";

export type SimulatedStep = { seq: number; kind: StepKind; cycleSeconds: number; stationIds: string[] };

export type SimulatedEvent = {
  number: number;
  kind: "pass" | "fail" | "rework" | "scrap";
  seq: number;
  stationId: string | null;
  attempt: number | null;
  at: number;
};

export type SimulatedUnit = {
  number: number;
  status: "waiting" | "in_process" | "in_repair" | "completed" | "scrapped";
  nextSeq: number | null;
  reworkCount: number;
  hadDefect: boolean;
  startedAt: number | null;
  finishedAt: number | null;
};

type Options = {
  steps: SimulatedStep[];
  qty: number;
  from: number;
  until: number;
  breaks: { start: number; end: number }[];
  random: () => number;
};

const FAIL_RATE: Record<StepKind, number> = { process: 0.012, inspect: 0.055 };
const SCRAP_SHARE = 0.12;
const MINUTE = 60_000;

type Run = { units: SimulatedUnit[]; events: SimulatedEvent[] };

type Job = { unit: SimulatedUnit; stepIndex: number; readyAt: number };

/** Plays a line minute by minute: stations work first come, first served, and some units fail and come back. */
export function simulateLine({ steps, qty, from, until, breaks, random }: Options): Run {
  const freeAt = new Map(steps.flatMap((s) => s.stationIds.map((id) => [id, from] as const)));
  const attempts = new Map<string, number>();
  const events: SimulatedEvent[] = [];
  const units = Array.from(
    { length: qty },
    (_, i): SimulatedUnit => ({
      number: i + 1,
      status: "waiting",
      nextSeq: steps[0]!.seq,
      reworkCount: 0,
      hadDefect: false,
      startedAt: null,
      finishedAt: null,
    }),
  );
  const jobs: Job[] = units.map((unit) => ({ unit, stepIndex: 0, readyAt: from }));

  const finishWork = (start: number, duration: number) => {
    let end = start + duration;
    for (const pause of breaks) {
      if (start < pause.end && end > pause.start) end += pause.end - Math.max(pause.start, start);
    }
    return end;
  };

  while (jobs.length) {
    let first = 0;
    for (let i = 1; i < jobs.length; i++) if (jobs[i]!.readyAt < jobs[first]!.readyAt) first = i;
    const { unit, stepIndex, readyAt } = jobs.splice(first, 1)[0]!;
    const step = steps[stepIndex]!;
    const stationId = step.stationIds.reduce((a, b) => (freeAt.get(b)! < freeAt.get(a)! ? b : a));
    const start = Math.max(readyAt, freeAt.get(stationId)!);
    const at = finishWork(start, step.cycleSeconds * 1000 * (0.95 + random() * 0.35));
    freeAt.set(stationId, at);
    if (at > until) continue;

    const key = `${unit.number}/${step.seq}`;
    const attempt = (attempts.get(key) ?? 0) + 1;
    attempts.set(key, attempt);
    const failed = unit.reworkCount === 0 && random() < FAIL_RATE[step.kind];
    unit.startedAt ??= at;
    events.push({
      number: unit.number,
      kind: failed ? "fail" : "pass",
      seq: step.seq,
      stationId,
      attempt,
      at,
    });

    if (!failed) {
      const next = steps[stepIndex + 1];
      unit.status = next ? "in_process" : "completed";
      unit.nextSeq = next?.seq ?? null;
      unit.finishedAt = next ? null : at;
      if (next) jobs.push({ unit, stepIndex: stepIndex + 1, readyAt: at });
      continue;
    }

    Object.assign(unit, { status: "in_repair", nextSeq: step.seq, hadDefect: true });
    const decidedAt = at + (8 + random() * 35) * MINUTE;
    if (decidedAt > until) continue;
    const decision = { number: unit.number, stationId: null, attempt: null, at: decidedAt };
    if (random() < SCRAP_SHARE) {
      events.push({ ...decision, kind: "scrap", seq: step.seq });
      Object.assign(unit, { status: "scrapped", nextSeq: null, finishedAt: decidedAt });
      continue;
    }
    const back = Math.max(0, stepIndex - 1);
    events.push({ ...decision, kind: "rework", seq: steps[back]!.seq });
    Object.assign(unit, { status: "in_process", nextSeq: steps[back]!.seq, reworkCount: 1 });
    jobs.push({ unit, stepIndex: back, readyAt: decidedAt });
  }
  return { units, events: events.sort((a, b) => a.at - b.at) };
}

/** Puts the last inspected unit on the repair bench when nothing else is waiting there. */
export function withUnitInRepair({ units, events }: Run, steps: SimulatedStep[]): Run {
  if (units.some((unit) => unit.status === "in_repair")) return { units, events };
  const inspections = new Set(steps.filter((step) => step.kind === "inspect").map((step) => step.seq));
  const last = events.findLast(
    (event) => event.kind === "pass" && inspections.has(event.seq) && !units[event.number - 1]!.hadDefect,
  );
  if (!last) return { units, events };
  return {
    units: units.map((unit) =>
      unit.number === last.number
        ? { ...unit, status: "in_repair", nextSeq: last.seq, hadDefect: true, finishedAt: null }
        : unit,
    ),
    events: events
      .filter((event) => event.number !== last.number || event.at <= last.at)
      .map((event) => (event === last ? { ...event, kind: "fail" } : event)),
  };
}
