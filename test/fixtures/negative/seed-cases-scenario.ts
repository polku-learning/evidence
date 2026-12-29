import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  boundary: b,
  cases: [1, 2],
  name: "seed rejected on cases scenario",
  run: async (_w, n) => ({ doubled: n * 2 }),
  seed: 42,
  spec: ["neg.seed.cases-scenario"],
  want: (n) => ({ doubled: n * 2 }),
});
