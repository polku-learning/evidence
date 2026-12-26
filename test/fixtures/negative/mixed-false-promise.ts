import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  cases: [true, false],
  name: "mixed false and promise rejected",
  run: (_world, ok) => (ok ? Promise.resolve({ ok: 1 }) : false),
  spec: ["neg.mixed-false-promise"],
  want: () => ({ ok: 1 }),
});
