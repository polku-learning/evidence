import { property } from "../../../src/index.ts";

const expected = { count: 1, extra: true };

property({
  cases: [1, 2],
  name: "extra key via variable in property want",
  run: (x) => ({ count: x }),
  spec: ["neg.extra-var"],
  want: () => expected,
});
