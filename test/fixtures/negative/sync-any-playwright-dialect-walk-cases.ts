import { createPlaywrightDialect } from "../../../src/playwright.js";

const dialect = createPlaywrightDialect<"neg.sync-any.playwright-dialect.walk.cases">();
declare const opaqueAny: (x: number) => any;

dialect.walk({
  cases: [1, 2],
  name: "sync any return rejected in playwright dialect walk cases",
  run: (_ctx, x): any => opaqueAny(x),
  spec: ["neg.sync-any.playwright-dialect.walk.cases"],
  want: (x) => ({ ok: x }),
});
