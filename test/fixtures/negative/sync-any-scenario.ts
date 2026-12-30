import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
declare const opaqueAny: () => any;

scenario({
  boundary: b,
  name: "sync any return rejected in scenario",
  run: (): any => opaqueAny(),
  spec: ["neg.sync-any.scenario"],
  want: () => ({ ok: 1 }),
});
