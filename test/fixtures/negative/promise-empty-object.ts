import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "promise empty object rejected",
  run: async () => ({}),
  spec: ["neg.promise-empty-object"],
  want: () => ({ ok: 1 }),
});
