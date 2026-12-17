import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const expected = { count: 1, extra: "nope" };

scenario({
  boundary: b,
  name: "extra key via variable in scenario want",
  run: async () => ({ count: 1 }),
  spec: ["neg.extra-scenario"],
  want: () => expected,
});
