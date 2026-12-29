import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "empty object evidence",
  run: () => ({}),
  spec: ["neg.6a"],
  want: () => ({}),
});
