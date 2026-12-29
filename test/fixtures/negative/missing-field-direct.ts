import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "missing required field in want",
  run: (x) => ({ count: x, status: 200 }),
  spec: ["neg.3a"],
  want: () => ({ status: 200 }),
});
