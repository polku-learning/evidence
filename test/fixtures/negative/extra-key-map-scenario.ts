import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const expected = new Map([["a", { count: 1, extra: "nope" }]]);

scenario({
  boundary: b,
  name: "extra key in Map value in scenario want",
  run: async (): Promise<Map<string, { readonly count: number }>> => new Map([["a", { count: 1 }]]),
  spec: ["neg.extra-map-scenario"],
  want: () => expected,
});
