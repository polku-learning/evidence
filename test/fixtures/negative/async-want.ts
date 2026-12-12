import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "async want rejected",
  run: async () => ({ a: 1 }),
  spec: ["neg.async-want"],
  want: async () => ({ a: 1 }),
});
