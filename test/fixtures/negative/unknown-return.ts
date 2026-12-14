import { property } from "../../../src/index.js";

declare const opaque: (x: number) => unknown;

property({
  cases: [1, 2],
  name: "unknown return rejected",
  run: (x): unknown => opaque(x),
  spec: ["neg.unknown"],
  want: () => ({ ok: 1 }),
});
