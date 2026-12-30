import { property } from "../../../src/index.js";

const expected = new Map([["a", { count: 1, extra: true }]]);

property({
  cases: ["a", "b"],
  name: "extra key in Map value in property want",
  run: (k): Map<string, { readonly count: number }> => new Map([[k, { count: k.length }]]),
  spec: ["neg.extra-map-value"],
  want: () => expected,
});
