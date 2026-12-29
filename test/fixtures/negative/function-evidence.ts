import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "function evidence rejected",
  run: () => (n: number) => n + 1,
  spec: ["neg.function"],
  want: () => (n: number) => n + 1,
});
