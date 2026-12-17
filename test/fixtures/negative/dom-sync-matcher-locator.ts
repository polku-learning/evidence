import { walk } from "../../../src/playwright.ts";

walk({
  name: "dom rejects synchronous value matcher on locator",
  run: async ({ dom, page }) => {
    dom(page.locator("#x")).toBeTruthy();
    return { step: "done" };
  },
  spec: ["neg.dom.sync.locator"],
  want: () => ({ step: "done" }),
});
