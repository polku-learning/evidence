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
