import { walk } from "../../../src/playwright.js";

walk<
  Promise<{ readonly n: 1 }> | Promise<{ readonly n: 2 }>,
  { readonly n: number },
  { readonly id: number }
>({
  name: "explicit generic async-union single-run walk rejects 1-arg want without cases",
  run: () => Promise.resolve({ n: 1 as const }),
  spec: ["neg.single-run.explicit-generic-async-union-walk"],
  want: (x) => ({ n: x.id }),
});
