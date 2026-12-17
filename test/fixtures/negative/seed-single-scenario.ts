import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  boundary: b,
  name: "seed rejected on single-run scenario",
  run: async () => ({ ok: 1 }),
  seed: 42,
  spec: ["neg.seed.single-scenario"],
  want: () => ({ ok: 1 }),
});
