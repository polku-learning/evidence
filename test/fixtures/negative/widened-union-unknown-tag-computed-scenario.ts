import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const computeCount = (x: number): number => x * 100;

scenario({
  boundary: b,
  cases: [0, 1],
  name: "unknown discriminant tag with computed field on widened async union in scenario",
  run: async (_world, x) => {
    if (x === 0) return { step: "first" };
    return { count: 100, step: "done" };
  },
  spec: ["neg.widened-union.unknown-tag-computed-scenario"],
  want: (x) => ({ count: computeCount(x), step: "ghost" }),
});
