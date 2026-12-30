import { createPlaywrightDialect } from "../../../src/playwright.js";

const dialect = createPlaywrightDialect<"neg.sync-any.playwright-dialect.walk">();
declare const opaqueAny: () => any;

dialect.walk({
  name: "sync any return rejected in playwright dialect walk",
  run: (): any => opaqueAny(),
  spec: ["neg.sync-any.playwright-dialect.walk"],
  want: () => ({ ok: 1 }),
});
