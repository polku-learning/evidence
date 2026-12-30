import { walk } from "../../../src/playwright.js";

walk({
  cases: [true, false],
  name: "cross-branch literal mismatch on widened async union in walk",
  run: async (_ctx, ok) => {
    if (ok) return { kind: "a", value: 100 };
    return { kind: "b", value: 200 };
  },
  spec: ["neg.widened-union.cross-branch-walk"],
  want: () => ({ kind: "a", value: 200 }),
});
