import { walk } from "../../../src/playwright.ts";

walk({
  name: "dom(page) rejects promise rejects matcher",
  run: async ({ dom, page }) => {
    await dom(page).rejects.toEqual("boom");
    return { step: "done" };
  },
  spec: ["neg.dom.page.rejects"],
  want: () => ({ step: "done" }),
});
