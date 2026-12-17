import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  boundary: b,
  cases: [],
  name: "empty cases in scenario",
  run: async (_w, x) => ({ x }),
  spec: ["neg.empty-cases.scenario"],
  want: (x) => ({ x }),
});
