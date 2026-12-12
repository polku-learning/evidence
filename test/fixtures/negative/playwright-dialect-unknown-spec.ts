import { createPlaywrightDialect } from "../../../src/playwright.ts";

const { walk } = createPlaywrightDialect<"spec.a" | "spec.b">();

walk({
  name: "scoped walk rejects unknown spec id",
  run: async ({ page }) => ({ url: page.url() }),
  spec: ["spec.c"],
  want: () => ({ url: "https://example.test" }),
});
