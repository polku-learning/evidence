import { property } from "../../../src/index.js";

const want = (_x: number): readonly ["a"] => ["a"] as const;

property({
  cases: [0, 1],
  name: "tuple union missing required element in want",
  run: (x): readonly ["a", 1] | readonly ["b"] => (x === 0 ? (["b"] as const) : (["a", 1] as const)),
  spec: ["neg.tuple-union-missing-element"],
  want,
});
