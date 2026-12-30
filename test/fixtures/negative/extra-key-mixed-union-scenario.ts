import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  cases: [true, false],
  name: "extra key on mixed sync and async union in scenario want",
  run: (_world, fast) =>
    fast
      ? { cached: true as const, value: 1 as const }
      : Promise.resolve({ cached: false as const, value: 2 as const }),
  spec: ["neg.extra-mixed-union-scenario"],
  want: (fast) =>
    fast
      ? { cached: true, value: 1 }
      : { cached: false, extra: "nope", value: 2 },
});
