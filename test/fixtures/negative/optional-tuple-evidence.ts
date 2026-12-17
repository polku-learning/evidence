import { property } from "../../../src/index.ts";

const maybeTuple = (n: number): [number?] => [n];

property({
  cases: [1, 2],
  name: "optional-only tuple evidence rejected",
  run: (n) => maybeTuple(n),
  spec: ["neg.optional-tuple-evidence"],
  want: (n) => maybeTuple(n),
});
