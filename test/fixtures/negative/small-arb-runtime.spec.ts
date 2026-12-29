import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { arb, property, scenario } from "../../../src/index.ts";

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

property({
  arb: arb.integer({ max: 25, min: 1 }),
  name: "arb.pre property fails minDistinct",
  run: (n) => {
    arb.pre(n <= 3);
    return { n };
  },
  seed: 1,
  spec: ["guard.arb-pre.property"],
  want: (n) => ({ n }),
});

scenario({
  arb: arb.integer({ max: 25, min: 1 }),
  boundary: b,
  name: "arb.pre scenario fails minDistinct",
  run: async (_w, n) => {
    arb.pre(n <= 3);
    return { n };
  },
  seed: 1,
  spec: ["guard.arb-pre.scenario"],
  want: (n) => ({ n }),
});

let propTopUpValidRuns = 0;
property({
  arb: arb.integer({ max: 40, min: 1 }),
  name: "arb.pre property propagates top-up error",
  run: (n) => {
    if (propTopUpValidRuns < 100) {
      arb.pre(n <= 5);
      propTopUpValidRuns += 1;
      return { n };
    }
    arb.pre(n % 2 === 0);
    throw new Error("top-up property boom");
  },
  seed: 1,
  spec: ["guard.arb-pre.property-top-up-error"],
  want: (n) => ({ n }),
});

let scenTopUpValidRuns = 0;
scenario({
  arb: arb.integer({ max: 40, min: 1 }),
  boundary: b,
  name: "arb.pre scenario propagates top-up error",
  run: async (_w, n) => {
    if (scenTopUpValidRuns < 20) {
      arb.pre(n <= 5);
      scenTopUpValidRuns += 1;
      return { n };
    }
    arb.pre(n % 2 === 0);
    throw new Error("top-up scenario boom");
  },
  seed: 1,
  spec: ["guard.arb-pre.scenario-top-up-error"],
  want: (n) => ({ n }),
});
