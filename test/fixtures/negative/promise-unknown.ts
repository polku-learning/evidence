import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
declare const opaqueAsync: () => Promise<unknown>;

scenario({
  boundary: b,
  name: "promise unknown rejected",
  run: async (): Promise<unknown> => await opaqueAsync(),
  spec: ["neg.promise-unknown"],
  want: () => ({ ok: 1 }),
});
