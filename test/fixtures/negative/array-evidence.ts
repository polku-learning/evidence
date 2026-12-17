import { property } from "../../../src/index.ts";

const list = (n: number): number[] => [n];

property({
  cases: [1, 2],
  name: "unconstrained array evidence rejected",
  run: (n) => list(n),
  spec: ["neg.array-evidence"],
  want: (n) => list(n),
});
