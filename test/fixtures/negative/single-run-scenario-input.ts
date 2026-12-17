import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  boundary: b,
  name: "single-run scenario rejects typed input parameter",
  run: async (_w, x: { readonly id: string }) => ({ id: x.id }),
  spec: ["neg.single-run.scenario"],
  want: (x: { readonly id: string }) => ({ id: x.id }),
});
