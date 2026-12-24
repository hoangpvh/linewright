import { it } from "vitest";
import { runChaos } from "./chaos";

it("ends in the state the floor really produced (seed 1)", () => runChaos(1));
