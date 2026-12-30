import { mintRuntimeBoundary } from "../../../src/harness.js";
import { createDialect } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const dialect = createDialect<"neg.sync-any.dialect.scenario.arb">();
declare const opaqueAny: (x: number) => any;

dialect.scenario({
  arb: dialect.arb.integer(),
  boundary: b,
  name: "sync any return rejected in dialect scenario arb",
  run: (_w, x): any => opaqueAny(x),
  spec: ["neg.sync-any.dialect.scenario.arb"],
  want: (x) => ({ ok: x }),
});
