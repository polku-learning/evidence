import { walk } from "../../../src/playwright.js";

walk({
  name: "dom rejects non-locator primitive",
  run: async ({ dom }) => {
    await dom(123).toBeVisible();
    return { step: "done" };
  },
  spec: ["neg.9"],
  want: () => ({ step: "done" }),
});
