import { it } from "vitest";
import { runChaos } from "./chaos";

it("ends in the state the floor really produced (seed 1)", { timeout: 60_000 }, () => runChaos(1));
