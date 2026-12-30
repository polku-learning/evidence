import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const expected = { count: 1, extra: "nope" } as const;

scenario({
  boundary: b,
  name: "extra key via variable in scenario want",
  run: async (): Promise<{ count: number }> => ({ count: 1 }),
  spec: ["neg.extra-scenario"],
  want: () => expected,
});
