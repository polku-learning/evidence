import { property } from "../../../src/index.ts";

const makeWant = (n: number): { readonly count: number; readonly extra: string } => ({
  count: n,
  extra: "nope",
});

property({
  cases: [1, 2],
  name: "extra key via helper in property want",
  run: (x) => ({ count: x }),
  spec: ["neg.extra-helper"],
  want: (x) => makeWant(x),
});
