import { walk } from "../../../src/playwright.ts";

walk({
  cases: [],
  name: "empty cases in walk",
  run: async (_ctx, x) => ({ x }),
  spec: ["neg.empty-cases.walk"],
  want: (x) => ({ x }),
});
