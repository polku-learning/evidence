import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  boundary: b,
  name: "single-run scenario rejects typed input parameter",
  run: async (_w, x: { readonly id: string }) => ({ id: x.id }),
  spec: ["neg.single-run.scenario"],
  want: (x: { readonly id: string }) => ({ id: x.id }),
});
