import { walk } from "../../../src/playwright.js";

walk<{ n: number }, { n: number }, { id: number }>({
  name: "explicit generic single-run walk cannot require want input",
  run: async () => ({ n: 1 }),
  spec: ["neg.single-run-walk-explicit-x"],
  want: (x: { id: number }) => ({ n: x.id }),
});
