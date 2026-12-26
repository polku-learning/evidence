import { walk } from "../../../src/playwright.ts";

walk({
  cases: [true, false],
  name: "multi-branch async walk unknown discriminant tag rejected",
  run: async (_ctx, ok) => {
    if (ok) return { outcome: "returned", value: 1 };
    return { message: "boom", outcome: "threw" };
  },
  spec: ["neg.async-multi-branch-unknown-tag-walk"],
  want: () => ({ outcome: "ghost", value: 1 }),
});
