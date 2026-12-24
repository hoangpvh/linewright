import { it } from "vitest";
import { runChaos } from "./chaos";

it("ends in the state the floor really produced (seed 2)", { timeout: 60_000 }, () => runChaos(2));
