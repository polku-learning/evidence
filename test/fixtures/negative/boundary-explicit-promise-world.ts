import { scenario } from "../../../src/index.js";
import { mintRuntimeBoundary } from "../../../src/harness.js";

const promiseBoundary = mintRuntimeBoundary<"fixture", Promise<{ id: number }>>({
  close: async (w) => {
    await w.then((v) => v.id);
  },
  kind: "fixture",
  open: () => Promise.resolve({ id: 1 }),
});

const thenableBoundary = mintRuntimeBoundary<"thenable", PromiseLike<{ id: number }>>({
  close: async (w) => {
    await w.then((v) => v.id);
  },
  kind: "thenable",
  open: () => Promise.resolve({ id: 1 }),
});

const unionBoundary = mintRuntimeBoundary<"union", { id: number } | Promise<{ id: number }>>({
  close: async (w) => {
    await w.then((v) => v.id);
  },
  kind: "union",
  open: () => Promise.resolve({ id: 1 }),
});

scenario({
  boundary: promiseBoundary,
  name: "rejects then() on explicit Promise world in scenario run",
  run: async (w) => ({ id: await w.then((v) => v.id) }),
  spec: ["neg.boundary.explicit-promise"],
  want: () => ({ id: 1 }),
});

void thenableBoundary;
void unionBoundary;
