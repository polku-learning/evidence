import { mintRuntimeBoundary } from "../../../src/harness.js";
import { arb, property, scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

property({
  arb: arb.constantFrom("a", "b", "c"),
  name: "small arb property fails minDistinct",
  run: (s) => ({ len: s.length }),
  spec: ["guard.small-arb.property"],
  want: () => ({ len: 1 }),
});

scenario({
  arb: arb.constantFrom("a", "b", "c"),
  boundary: b,
  name: "small arb scenario fails minDistinct",
  run: async (_w, s) => ({ len: s.length }),
  spec: ["guard.small-arb.scenario"],
  want: () => ({ len: 1 }),
});

scenario({
  arb: arb.integer({ max: 50, min: 1 }),
  boundary: b,
  name: "bounded arb scenario shrinks counterexample on seed 397",
  run: async (_w, n) => ({ ok: n < 40 ? 1 : 0 }),
  seed: 397,
  spec: ["guard.shrink.scenario"],
  want: () => ({ ok: 1 }),
});

property({
  arb: arb.integer({ max: 50, min: 1 }),
  name: "bounded arb property shrinks counterexample on seed 397",
  run: (n) => ({ ok: n < 40 ? 1 : 0 }),
  seed: 397,
  spec: ["guard.shrink.property"],
  want: () => ({ ok: 1 }),
});
