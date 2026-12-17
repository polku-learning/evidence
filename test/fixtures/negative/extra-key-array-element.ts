import { property } from "../../../src/index.ts";

const makeItems = (n: number): readonly { readonly count: number; readonly extra: boolean }[] => [
  { count: n, extra: true },
];

property({
  cases: [1, 2],
  name: "extra key in array element in want",
  run: (x) => ({ items: [x].map((count) => ({ count })) }),
  spec: ["neg.extra-array"],
  want: (x) => ({ items: makeItems(x) }),
});
