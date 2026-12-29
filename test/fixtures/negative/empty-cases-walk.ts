import { walk } from "../../../src/playwright.js";

walk({
  cases: [],
  name: "empty cases in walk",
  run: async (_ctx, x) => ({ x }),
  spec: ["neg.empty-cases.walk"],
  want: (x) => ({ x }),
});
