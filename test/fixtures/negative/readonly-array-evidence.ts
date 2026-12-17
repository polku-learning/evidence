import { property } from "../../../src/index.ts";

const list = (s: string): readonly string[] => [s];

property({
  cases: ["a", "b"],
  name: "readonly array evidence rejected",
  run: (s) => list(s),
  spec: ["neg.readonly-array-evidence"],
  want: (s) => list(s),
});
