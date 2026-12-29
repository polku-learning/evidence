import { property } from "../../../src/index.js";

property({
  cases: [1, 2],
  name: "never want rejected",
  run: (x) => ({ value: x }),
  spec: ["neg.never-want"],
  want: (): never => {
    throw new Error("boom");
  },
});
