import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  cases: [true, false],
  name: "multi-branch async unknown discriminant tag rejected",
  run: async (_world, ok) => {
    if (ok) return { outcome: "returned", value: 1 };
    return { message: "boom", outcome: "threw" };
  },
  spec: ["neg.async-multi-branch-unknown-tag-scenario"],
  want: () => ({ outcome: "ghost", value: 1 }),
});
