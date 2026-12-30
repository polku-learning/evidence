import { walk } from "../../../src/playwright.js";

declare const opaqueAny: (x: number) => any;

walk({
  cases: [1, 2],
  name: "sync any return rejected in walk cases",
  run: (_ctx, x): any => opaqueAny(x),
  spec: ["neg.sync-any.walk.cases"],
  want: (x) => ({ ok: x }),
});
