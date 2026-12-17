import { walk } from "../../../src/playwright.ts";

walk({
  name: "walk promise never rejected",
  run: async (): Promise<never> => {
    throw new Error("boom");
  },
  spec: ["neg.walk-promise-never"],
  want: () => ({ ok: 1 }),
});
