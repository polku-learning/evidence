import { property } from "../../../src/index.js";

property({
  cases: [true, false],
  name: "cross-branch literal mismatch on widened union in property",
  run: (ok) => (ok ? { kind: "a", value: 100 } : { kind: "b", value: 200 }),
  spec: ["neg.widened-union.cross-branch-property"],
  want: () => ({ kind: "a", value: 200 }),
});
