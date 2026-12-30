import { mintRuntimeBoundary } from "../../../src/harness.js";
import { createDialect } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const dialect = createDialect<"neg.sync-any.dialect.scenario">();
declare const opaqueAny: () => any;

dialect.scenario({
  boundary: b,
  name: "sync any return rejected in dialect scenario",
  run: (): any => opaqueAny(),
  spec: ["neg.sync-any.dialect.scenario"],
  want: () => ({ ok: 1 }),
});
