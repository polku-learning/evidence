import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
declare const opaqueAny: () => Promise<any>;

scenario({
  boundary: b,
  name: "promise any rejected",
  run: async (): Promise<any> => await opaqueAny(),
  spec: ["neg.promise-any"],
  want: () => ({ ok: 1 }),
});
