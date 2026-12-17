import { createDialect } from "../../../src/index.ts";

const d = createDialect<"neg.extra-dialect">();
const makeWant = (n: number): { readonly count: number; readonly extra: number } => ({
  count: n,
  extra: 99,
});

d.property({
  cases: [1, 2],
  name: "extra key via helper in createDialect property want",
  run: (x) => ({ count: x }),
  spec: ["neg.extra-dialect"],
  want: (x) => makeWant(x),
});
