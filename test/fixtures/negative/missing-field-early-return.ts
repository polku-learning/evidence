import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "early return plus missing field in want",
  run: (x) => {
    if (x === 0) return { step: "first" };
    return { count: x, step: "done" };
  },
  spec: ["neg.3b"],
  want: () => ({ step: "done" }),
});
