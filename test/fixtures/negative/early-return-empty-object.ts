import { property } from "../../../src/index.ts";

property({
  cases: [0, 1],
  name: "early return empty object in union rejected",
  run: (x) => {
    if (x === 0) return {};
    return { a: x };
  },
  spec: ["neg.early-empty"],
  want: (x) => ({ a: x }),
});
