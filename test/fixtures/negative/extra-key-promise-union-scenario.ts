import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  cases: [true, false],
  name: "extra key on branching Promise union in scenario want",
  run: (_world, ok) =>
    ok
      ? Promise.resolve({ outcome: "ok" as const, value: 1 as const })
      : Promise.resolve({ code: "E_FAIL" as const, outcome: "err" as const }),
  spec: ["neg.extra-promise-union-scenario"],
  want: (ok) =>
    ok
      ? { extra: "nope", outcome: "ok", value: 1 }
      : { code: "E_FAIL", outcome: "err" },
});
