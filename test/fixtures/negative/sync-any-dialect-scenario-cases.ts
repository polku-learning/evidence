import { mintRuntimeBoundary } from "../../../src/harness.js";
import { createDialect } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const dialect = createDialect<"neg.sync-any.dialect.scenario.cases">();
declare const opaqueAny: (x: number) => any;

dialect.scenario({
  boundary: b,
  cases: [1, 2],
  name: "sync any return rejected in dialect scenario cases",
  run: (_w, x): any => opaqueAny(x),
  spec: ["neg.sync-any.dialect.scenario.cases"],
  want: (x) => ({ ok: x }),
});
