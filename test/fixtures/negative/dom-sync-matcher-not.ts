import { walk } from "../../../src/playwright.ts";

walk({
  name: "dom rejects synchronous value matcher on negated locator",
  run: async ({ dom, page }) => {
    dom(page.locator("#x")).not.toBeDefined();
    return { step: "done" };
  },
  spec: ["neg.dom.sync.not"],
  want: () => ({ step: "done" }),
});
