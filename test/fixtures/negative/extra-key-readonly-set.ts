import { property } from "../../../src/index.js";

const expected: ReadonlySet<{ readonly count: number; readonly extra: boolean }> = new Set([
  { count: 1, extra: true },
]);

property({
  cases: [1, 2],
  name: "extra key in ReadonlySet element in property want",
  run: (x): Set<{ readonly count: number }> => new Set([{ count: x }]),
  spec: ["neg.extra-readonly-set"],
  want: () => expected,
});
