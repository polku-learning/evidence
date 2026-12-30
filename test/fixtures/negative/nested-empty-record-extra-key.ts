import { property } from "../../../src/index.js";

const expected = { meta: { typo: 1 } };

property({
  cases: [1, 2],
  name: "extra key in nested empty record in want",
  run: () => ({ meta: {} }),
  spec: ["neg.nested-empty-record"],
  want: () => expected,
});
