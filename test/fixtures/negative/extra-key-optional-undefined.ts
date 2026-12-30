import { property } from "../../../src/index.js";

const expected: { readonly a: number; readonly extra?: undefined } = { a: 1 };

property({
  cases: [1, 2],
  name: "extra optional undefined key in property want",
  run: (x) => ({ a: x }),
  spec: ["neg.extra-optional-undefined"],
  want: () => expected,
});
