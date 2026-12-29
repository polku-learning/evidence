import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "async run inside property",
  run: async (x) => ({ doubled: x * 2 }),
  spec: ["neg.7"],
  want: (x) => ({ doubled: x * 2 }),
});
