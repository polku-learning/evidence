import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "promise boolean rejected",
  run: async () => true,
  spec: ["neg.promise-boolean"],
  want: () => ({ ok: 1 }),
});
