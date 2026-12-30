import { walk } from "../../../src/playwright.js";

walk<{ readonly n: number }, { readonly n: number }, { readonly id: number }>({
  name: "explicit generic single-run walk rejects 1-arg want without cases",
  run: () => ({ n: 1 }),
  spec: ["neg.single-run.explicit-generic-walk"],
  want: (x) => ({ n: x.id }),
});
