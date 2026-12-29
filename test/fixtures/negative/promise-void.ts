import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "promise void rejected",
  run: async () => {},
  spec: ["neg.promise-void"],
  want: () => ({ ok: 1 }),
});
