import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
declare const opaqueAsync: () => Promise<unknown>;

scenario({
  boundary: b,
  name: "promise unknown rejected",
  run: async (): Promise<unknown> => await opaqueAsync(),
  spec: ["neg.promise-unknown"],
  want: () => ({ ok: 1 }),
});
