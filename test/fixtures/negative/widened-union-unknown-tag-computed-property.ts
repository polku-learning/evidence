import { property } from "../../../src/index.js";

const computeCount = (x: number): number => x * 100;

property({
  cases: [0, 1],
  name: "unknown discriminant tag with computed field on widened union in property",
  run: (x) => {
    if (x === 0) return { step: "first" };
    return { count: 100, step: "done" };
  },
  spec: ["neg.widened-union.unknown-tag-computed-property"],
  want: (x) => ({ count: computeCount(x), step: "ghost" }),
});
