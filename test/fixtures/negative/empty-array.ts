import { property } from "../../../src/index.ts";

property({
  cases: [1, 2],
  name: "empty array evidence",
  run: () => [],
  spec: ["neg.6b"],
  want: () => [],
});
