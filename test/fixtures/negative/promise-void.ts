import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "promise void rejected",
  run: async () => {},
  spec: ["neg.promise-void"],
  want: () => ({ ok: 1 }),
});
