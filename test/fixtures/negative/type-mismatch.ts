import { property } from "../../../src/index.ts";

property({
  cases: [1, 2],
  name: "field type mismatch",
  run: (x) => ({ count: x }),
  spec: ["neg.4"],
  want: () => ({ count: "1" }),
});
