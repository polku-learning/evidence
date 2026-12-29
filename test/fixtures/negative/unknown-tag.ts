import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "unknown discriminant tag in want",
  run: (x) => {
    if (x === 0) return { step: "first" };
    return { count: x, step: "done" };
  },
  spec: ["neg.10"],
  want: () => ({ count: 1, step: "ghost" }),
});
