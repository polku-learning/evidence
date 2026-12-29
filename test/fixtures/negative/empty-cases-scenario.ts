import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  boundary: b,
  cases: [],
  name: "empty cases in scenario",
  run: async (_w, x) => ({ x }),
  spec: ["neg.empty-cases.scenario"],
  want: (x) => ({ x }),
});
