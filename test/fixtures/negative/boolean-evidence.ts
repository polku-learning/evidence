import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "single boolean evidence",
  run: (x) => x > 0,
  spec: ["neg.5"],
  want: () => true,
});
