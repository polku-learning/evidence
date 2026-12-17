import { property } from "../../../src/index.ts";

property({
  cases: [1, 2],
  name: "never return rejected",
  run: (): never => {
    throw new Error("boom");
  },
  spec: ["neg.never-return"],
  want: () => ({ ok: 1 }),
});
