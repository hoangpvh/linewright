import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type SimulatedStep, simulateLine, withUnitInRepair } from "@/domain/line-simulation";

const HOUR = 3_600_000;
const steps: SimulatedStep[] = [
  { seq: 1, kind: "process", cycleSeconds: 40, stationIds: ["a", "b"] },
  { seq: 2, kind: "inspect", cycleSeconds: 20, stationIds: ["c"] },
  { seq: 3, kind: "process", cycleSeconds: 15, stationIds: ["d"] },
];

function randomFrom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

const play = (seed: number, hours: number) =>
  simulateLine({ steps, qty: 300, from: 0, until: hours * HOUR, breaks: [], random: randomFrom(seed) });

const seeds = fc.integer({ min: 1, max: 1_000_000 });

describe("the simulated line", () => {
  it("never shows a unit at a step before it passed the one ahead of it", () => {
    fc.assert(
      fc.property(seeds, (seed) => {
        const { units, events } = play(seed, 2);
        for (const unit of units.filter((u) => u.status === "completed")) {
          const passed = events
            .filter((e) => e.number === unit.number && e.kind === "pass")
            .map((e) => e.seq);
          expect(passed.slice(-steps.length).at(-1)).toBe(3);
          expect(new Set(passed)).toEqual(new Set([1, 2, 3]));
        }
      }),
      { numRuns: 30 },
    );
  });

  it("always leaves a unit for the repair bench, and its history ends with the defect", () => {
    fc.assert(
      fc.property(seeds, fc.double({ min: 0.1, max: 3, noNaN: true }), (seed, hours) => {
        const { units, events } = withUnitInRepair(play(seed, hours), steps);
        const inRepair = units.filter((unit) => unit.status === "in_repair");
        expect(inRepair.length).toBeGreaterThan(0);
        for (const unit of inRepair) {
          const history = events.filter((event) => event.number === unit.number);
          expect(history.at(-1)).toMatchObject({ kind: "fail", seq: unit.nextSeq });
        }
      }),
      { numRuns: 60 },
    );
  });
});
