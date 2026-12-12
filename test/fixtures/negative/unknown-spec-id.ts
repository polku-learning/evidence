import { createDialect } from "../../../src/index.js";

const dialect = createDialect<"known.spec.1" | "known.spec.2">();

dialect.property({
  cases: [1, 2],
  name: "unknown spec id rejected",
  run: (x) => ({ value: x }),
  spec: ["unknown.spec.999"],
  want: (x) => ({ value: x }),
});
