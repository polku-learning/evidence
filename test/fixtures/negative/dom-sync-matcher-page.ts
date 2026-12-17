import { walk } from "../../../src/playwright.ts";

walk({
  name: "dom rejects synchronous value matcher on page",
  run: async ({ dom, page }) => {
    dom(page).toBeTruthy();
    return { step: "done" };
  },
  spec: ["neg.dom.sync.page"],
  want: () => ({ step: "done" }),
});
