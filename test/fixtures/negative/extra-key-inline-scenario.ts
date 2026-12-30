import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "inline extra key in scenario want",
  run: async () => ({ count: 1 }),
  spec: ["neg.extra-inline-scenario"],
  want: () => ({ count: 1, extra: "nope" }),
});
