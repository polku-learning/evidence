import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  cases: [true, false],
  name: "promise union with boolean rejected",
  run: (_world, ok) => (ok ? Promise.resolve({ ok: 1 }) : Promise.resolve(false)),
  spec: ["neg.promise-union-boolean"],
  want: () => ({ ok: 1 }),
});
