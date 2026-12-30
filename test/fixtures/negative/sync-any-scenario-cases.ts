import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
declare const opaqueAny: (x: number) => any;

scenario({
  boundary: b,
  cases: [1, 2],
  name: "sync any return rejected in scenario cases",
  run: (_w, x): any => opaqueAny(x),
  spec: ["neg.sync-any.scenario.cases"],
  want: (x) => ({ ok: x }),
});
