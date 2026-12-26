import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "single-branch async unknown discriminant tag rejected",
  run: async () => ({ outcome: "returned", value: 1 }),
  spec: ["neg.async-unknown-tag-scenario"],
  want: () => ({ outcome: "ghost", value: 1 }),
});
