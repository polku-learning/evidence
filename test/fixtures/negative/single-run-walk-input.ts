import { walk } from "../../../src/playwright.ts";

walk({
  name: "single-run walk rejects typed input parameter",
  run: async ({ page }, x: { readonly route: string }) => ({
    url: `${page.url()}${x.route}`,
  }),
  spec: ["neg.single-run.walk"],
  want: (x: { readonly route: string }) => ({ url: x.route }),
});
