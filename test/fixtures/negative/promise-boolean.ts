import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "promise boolean rejected",
  run: async () => true,
  spec: ["neg.promise-boolean"],
  want: () => ({ ok: 1 }),
});
