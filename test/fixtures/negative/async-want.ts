import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "async want rejected",
  run: async () => ({ a: 1 }),
  spec: ["neg.async-want"],
  want: async () => ({ a: 1 }),
});
