import { property } from "../../../src/index.ts";

const tag = Symbol("tag");

property({
  cases: [1, 2],
  name: "symbol-only object evidence",
  run: (x) => ({ [tag]: x }),
  spec: ["neg.symbol-only"],
  want: (x) => ({ [tag]: x }),
});
