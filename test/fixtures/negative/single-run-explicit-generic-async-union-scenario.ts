import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario<
  {},
  Promise<{ readonly n: 1 }> | Promise<{ readonly n: 2 }>,
  { readonly n: number },
  { readonly id: number }
>({
  boundary: b,
  name: "explicit generic async-union single-run scenario rejects 1-arg want without arb or cases",
  run: () => Promise.resolve({ n: 1 as const }),
  spec: ["neg.single-run.explicit-generic-async-union-scenario"],
  want: (x) => ({ n: x.id }),
});
