import { property } from "../../../src/index.js";

const makeEvidence = (x: number): { readonly then: {}; readonly value: number } => ({
  then: { step: x },
  value: x,
});

property({
  cases: [1, 2],
  name: "then typed as empty object type inside property",
  run: (x) => makeEvidence(x),
  spec: ["neg.then-empty-object"],
  want: (x) => makeEvidence(x),
});
