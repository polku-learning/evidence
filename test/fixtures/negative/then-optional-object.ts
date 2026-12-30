import { property } from "../../../src/index.js";

const makeEvidence = (x: number): { readonly then?: object; readonly value: number } => ({
  then: { step: x },
  value: x,
});

property({
  cases: [1, 2],
  name: "optional then typed as object inside property",
  run: (x) => makeEvidence(x),
  spec: ["neg.then-optional-object"],
  want: (x) => makeEvidence(x),
});
