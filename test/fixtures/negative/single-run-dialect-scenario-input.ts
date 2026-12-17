import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { createDialect } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });
const { scenario } = createDialect<"neg.single-run.dialect">();

scenario({
  boundary: b,
  name: "single-run dialect scenario rejects typed input parameter",
  run: async (_w, x: { readonly id: string }) => ({ id: x.id }),
  spec: ["neg.single-run.dialect"],
  want: (x: { readonly id: string }) => ({ id: x.id }),
});
