import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "promise empty object rejected",
  run: async () => ({}),
  spec: ["neg.promise-empty-object"],
  want: () => ({ ok: 1 }),
});
