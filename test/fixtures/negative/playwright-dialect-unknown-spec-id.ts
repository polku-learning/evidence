import { createPlaywrightDialect } from "../../../src/playwright.ts";

const dialect = createPlaywrightDialect<"known.walk.1" | "known.walk.2">();

dialect.walk({
  name: "unknown walk spec id rejected",
  run: async ({ page }) => ({ url: page.url() }),
  spec: ["unknown.walk.999"],
  want: () => ({ url: "https://example.test" }),
});
