import { mintRuntimeBoundary } from "../../../src/harness.js";
import type { ScenarioOptions, SpecId } from "../../../src/index.js";

const boundary = mintRuntimeBoundary({
  kind: "mem",
  open: () => ({ ok: 1 }),
});

const opts: ScenarioOptions<SpecId, { ok: number }, { id: number }, { n: number }, { n: number }> = {
  boundary,
  name: "explicit ScenarioOptions single-run cannot require want input",
  run: () => ({ n: 1 }),
  spec: ["neg.single-run-scenario-opts-explicit-x"],
  want: (x: { id: number }) => ({ n: x.id }),
};

void opts;
