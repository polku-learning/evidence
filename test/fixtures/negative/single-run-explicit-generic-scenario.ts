import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario<{}, { readonly n: number }, { readonly n: number }, { readonly id: number }>({
  boundary: b,
  name: "explicit generic single-run scenario rejects 1-arg want without arb or cases",
  run: () => ({ n: 1 }),
  spec: ["neg.single-run.explicit-generic-scenario"],
  want: (x) => ({ n: x.id }),
});
