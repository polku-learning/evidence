import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "disjoint literal in want rejected",
  run: (n) => ({ n, status: "ok" }),
  spec: ["neg.disjoint-literal"],
  want: (n) => ({ n, status: "err" }),
});
