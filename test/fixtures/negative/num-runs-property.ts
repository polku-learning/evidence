import { arb, property } from "../../../src/index.ts";

property({
  arb: arb.integer({ max: 100, min: 1 }),
  name: "numRuns rejected on property",
  numRuns: 2,
  run: (n) => ({ doubled: n * 2 }),
  spec: ["neg.num-runs.property"],
  want: (n) => ({ doubled: n * 2 }),
});
