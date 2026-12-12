import { walk } from "../../../src/playwright.ts";

walk({
  name: "dom(locator) rejects generic toBeTruthy matcher",
  run: async ({ dom, page }) => {
    dom(page.locator("#submit")).toBeTruthy();
    return { step: "done" };
  },
  spec: ["neg.dom.locator.truthy"],
  want: () => ({ step: "done" }),
});
