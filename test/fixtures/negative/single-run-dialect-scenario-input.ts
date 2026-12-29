import { mintRuntimeBoundary } from "../../../src/harness.js";
import { createDialect } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });
const { scenario } = createDialect<"neg.single-run.dialect">();

scenario({
  boundary: b,
  name: "single-run dialect scenario rejects typed input parameter",
  run: async (_w, x: { readonly id: string }) => ({ id: x.id }),
  spec: ["neg.single-run.dialect"],
  want: (x: { readonly id: string }) => ({ id: x.id }),
});
