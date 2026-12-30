import { createPlaywrightDialect } from "../../../src/playwright.js";

const pw = createPlaywrightDialect<"neg.extra-pw-dialect-walk">();

pw.walk({
  name: "extra key in createPlaywrightDialect walk want",
  run: async () => ({ path: "/home" }),
  spec: ["neg.extra-pw-dialect-walk"],
  want: () => ({ extra: "nope", path: "/home" }),
});
