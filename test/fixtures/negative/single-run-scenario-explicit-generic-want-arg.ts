import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const boundary = mintRuntimeBoundary({
  kind: "mem",
  open: () => ({ ok: 1 }),
});

scenario<{ ok: number }, { n: number }, { n: number }, { id: number }>({
  boundary,
  name: "explicit generic single-run scenario cannot require want input",
  run: () => ({ n: 1 }),
  spec: ["neg.single-run-scenario-explicit-x"],
  want: (x: { id: number }) => ({ n: x.id }),
});
