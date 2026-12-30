import { mintRuntimeBoundary } from "../../../src/harness.js";
import { arb, property, scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "pre-mem", open: () => ({ ok: 1 }) });

property({
  arb: arb.integer({ max: 100, min: 1 }),
  name: "failing arb.pre property shrinks counterexample",
  run: (n) => {
    arb.pre(n >= 10);
    return { ok: n < 40 ? 1 : 0 };
  },
  seed: 397,
  spec: ["guard.pre.shrink.property"],
  want: () => ({ ok: 1 }),
});

scenario({
  arb: arb.integer({ max: 100, min: 1 }),
  boundary: b,
  name: "failing arb.pre scenario shrinks counterexample",
  run: async (_w, n) => {
    arb.pre(n >= 10);
    return { ok: n < 40 ? 1 : 0 };
  },
  seed: 397,
  spec: ["guard.pre.shrink.scenario"],
  want: () => ({ ok: 1 }),
});

property({
  arb: arb.integer({ max: 10, min: 1 }),
  name: "narrow arb.pre property fails minDistinct",
  run: (n) => {
    arb.pre(n <= 5);
    return { n };
  },
  seed: 42,
  spec: ["guard.pre.min-distinct.property"],
  want: (n) => ({ n }),
});

scenario({
  arb: arb.integer({ max: 10, min: 1 }),
  boundary: b,
  name: "narrow arb.pre scenario fails minDistinct",
  run: async (_w, n) => {
    arb.pre(n <= 5);
    return { n };
  },
  seed: 42,
  spec: ["guard.pre.min-distinct.scenario"],
  want: (n) => ({ n }),
});
