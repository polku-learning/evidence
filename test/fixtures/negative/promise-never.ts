import { mintRuntimeBoundary } from "../../../src/harness.ts";
import { scenario } from "../../../src/index.ts";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({}) });

scenario({
  boundary: b,
  name: "promise never rejected",
  run: async (): Promise<never> => {
    throw new Error("boom");
  },
  spec: ["neg.promise-never"],
  want: () => ({ ok: 1 }),
});
