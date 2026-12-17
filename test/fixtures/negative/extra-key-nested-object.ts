import { property } from "../../../src/index.ts";

const expected = { outer: { count: 1, extra: "nested" } };

property({
  cases: [1, 2],
  name: "extra key in nested object in want",
  run: (x) => ({ outer: { count: x } }),
  spec: ["neg.extra-nested"],
  want: () => expected,
});
