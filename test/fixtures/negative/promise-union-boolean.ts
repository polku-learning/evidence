import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  cases: [true, false],
  name: "promise union with boolean rejected",
  run: (_world, ok) => (ok ? Promise.resolve({ ok: 1 }) : Promise.resolve(false)),
  spec: ["neg.promise-union-boolean"],
  want: () => ({ ok: 1 }),
});
