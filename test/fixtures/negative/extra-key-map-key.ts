import { property } from "../../../src/index.js";

const expected = new Map([[{ extra: true, id: 1 }, { count: 1 }]]);

property({
  cases: [1, 2],
  name: "extra key in Map key in property want",
  run: (x): Map<{ readonly id: number }, { readonly count: number }> =>
    new Map([[{ id: x }, { count: x }]]),
  spec: ["neg.extra-map-key"],
  want: () => expected,
});
