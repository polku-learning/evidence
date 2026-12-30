import { property } from "../../../src/index.js";

const makeEvidence = (x: number): { readonly then: object | string; readonly value: number } => ({
  then: x > 1 ? { step: x } : `step-${x}`,
  value: x,
});

property({
  cases: [1, 2],
  name: "then typed as object or string union inside property",
  run: (x) => makeEvidence(x),
  spec: ["neg.then-object-or-string"],
  want: (x) => makeEvidence(x),
});
