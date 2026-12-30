import { property } from "../../../src/index.js";

declare const opaqueAny: (x: number) => any;

property({
  cases: [1, 2],
  name: "sync any return rejected in property with TS2322",
  run: (x): any => opaqueAny(x),
  spec: ["neg.sync-any.property"],
  want: (x) => ({ ok: x }),
});
