import { property } from "../../../src/index.js";

property({
  cases: [1],
  name: "single case in property",
  run: (x) => ({ doubled: x * 2 }),
  spec: ["neg.8"],
  want: (x) => ({ doubled: x * 2 }),
});
