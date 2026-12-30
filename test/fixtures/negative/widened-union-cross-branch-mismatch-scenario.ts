import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  cases: [true, false],
  name: "cross-branch literal mismatch on widened async union in scenario",
  run: async (_world, ok) => {
    if (ok) return { kind: "a", value: 100 };
    return { kind: "b", value: 200 };
  },
  spec: ["neg.widened-union.cross-branch-scenario"],
  want: () => ({ kind: "a", value: 200 }),
});
