import { property } from "../../../src/index.ts";

property({
  cases: [1, 2],
  name: "custom thenable return inside property",
  run: (x) => ({
    then: () => x,
    value: x,
  }),
  spec: ["neg.custom-thenable"],
  want: (x) => ({
    then: () => x,
    value: x,
  }),
});
