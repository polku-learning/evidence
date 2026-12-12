import { mintRuntimeBoundary } from "../../../src/harness.js";
import { arb, scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  arb: arb.integer({ max: 100, min: 1 }),
  boundary: b,
  name: "numRuns rejected on scenario",
  numRuns: 2,
  run: async (_w, n) => ({ doubled: n * 2 }),
  spec: ["neg.num-runs.scenario"],
  want: (n) => ({ doubled: n * 2 }),
});
