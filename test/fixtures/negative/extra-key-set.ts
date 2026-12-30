import { property } from "../../../src/index.js";

const expected = new Set([{ count: 1, extra: true }]);

property({
  cases: [1, 2],
  name: "extra key in Set element in property want",
  run: (x): Set<{ readonly count: number }> => new Set([{ count: x }]),
  spec: ["neg.extra-set"],
  want: () => expected,
});
