import { mintRuntimeBoundary } from "../../../src/harness.js";
import { arb, scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
declare const opaqueAny: (x: number) => any;

scenario({
  arb: arb.integer(),
  boundary: b,
  name: "sync any return rejected in scenario arb",
  run: (_w, x): any => opaqueAny(x),
  spec: ["neg.sync-any.scenario.arb"],
  want: (x) => ({ ok: x }),
});
