import { mintRuntimeBoundary } from "../../../src/harness.js";
import { createDialect } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });
const d = createDialect<"neg.extra-dialect-scenario">();

d.scenario({
  boundary: b,
  name: "extra key in createDialect scenario want",
  run: async () => ({ count: 1 }),
  spec: ["neg.extra-dialect-scenario"],
  want: () => ({ count: 1, extra: "nope" }),
});
