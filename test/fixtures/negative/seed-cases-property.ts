import { property } from "../../../src/index.ts";

property({
  cases: [1, 2],
  name: "seed rejected on cases property",
  run: (n) => ({ doubled: n * 2 }),
  seed: 42,
  spec: ["neg.seed.cases-property"],
  want: (n) => ({ doubled: n * 2 }),
});
