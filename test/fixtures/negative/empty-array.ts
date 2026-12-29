import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "empty array evidence",
  run: () => [],
  spec: ["neg.6b"],
  want: () => [],
});
