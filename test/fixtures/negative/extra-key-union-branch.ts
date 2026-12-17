import { property } from "../../../src/index.ts";

const makeBranch = (
  n: number
): { readonly step: "first" } | { readonly count: number; readonly extra: string; readonly step: "done" } =>
  n === 0 ? { step: "first" } : { count: n, extra: "bad", step: "done" };

property({
  cases: [0, 1],
  name: "extra key in union branch in want",
  run: (x) => {
    if (x === 0) return { step: "first" };
    return { count: x, step: "done" };
  },
  spec: ["neg.extra-union"],
  want: (x) => makeBranch(x),
});
