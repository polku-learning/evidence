import { walk } from "../../../src/playwright.ts";

walk({
  name: "single-branch async walk unknown discriminant tag rejected",
  run: async () => ({ outcome: "returned", value: 1 }),
  spec: ["neg.async-unknown-tag-walk"],
  want: () => ({ outcome: "ghost", value: 1 }),
});
