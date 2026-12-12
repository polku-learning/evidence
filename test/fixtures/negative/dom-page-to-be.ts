import { walk } from "../../../src/playwright.ts";

walk({
  name: "dom(page) rejects generic toBe matcher",
  run: async ({ dom, page }) => {
    dom(page).toBe(page);
    return { step: "done" };
  },
  spec: ["neg.dom.page.tobe"],
  want: () => ({ step: "done" }),
});
