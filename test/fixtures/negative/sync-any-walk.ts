import { walk } from "../../../src/playwright.js";

declare const opaqueAny: () => any;

walk({
  name: "sync any return rejected in walk",
  run: (): any => opaqueAny(),
  spec: ["neg.sync-any.walk"],
  want: () => ({ ok: 1 }),
});
