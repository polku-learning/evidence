import { property } from "../../../src/index.js";

const expected: ReadonlyMap<string, { readonly count: number; readonly extra: boolean }> = new Map([
  ["a", { count: 1, extra: true }],
]);

property({
  cases: ["a", "b"],
  name: "extra key in ReadonlyMap value in property want",
  run: (k): Map<string, { readonly count: number }> => new Map([[k, { count: k.length }]]),
  spec: ["neg.extra-readonly-map"],
  want: () => expected,
});
