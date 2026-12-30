import { walk } from "../../../src/playwright.js";

const computeCount = (x: number): number => x * 100;

walk({
  cases: [0, 1],
  name: "unknown discriminant tag with computed field on widened async union in walk",
  run: async (_ctx, x) => {
    if (x === 0) return { step: "first" };
    return { count: 100, step: "done" };
  },
  spec: ["neg.widened-union.unknown-tag-computed-walk"],
  want: (x) => ({ count: computeCount(x), step: "ghost" }),
});
