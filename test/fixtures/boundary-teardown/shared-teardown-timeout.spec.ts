import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

let openCount = 0;
let closeCount = 0;

const slowCloseBoundary = mintRuntimeBoundary({
  close: async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
    closeCount += 1;
    process.stdout.write(`BOUNDARY_EVENT:close:${closeCount}\n`);
  },
  kind: "shared-slow-close",
  open: async () => {
    openCount += 1;
    process.stdout.write(`BOUNDARY_EVENT:open:${openCount}\n`);
    return { id: openCount };
  },
});

scenario({
  boundary: slowCloseBoundary,
  name: "first scenario with tight timeout passes",
  run: async (world) => ({ id: world.id, step: 1 }),
  spec: ["fixture.teardown.tight-timeout"],
  timeout: 30,
  want: () => ({ id: 1, step: 1 }),
});

scenario({
  boundary: slowCloseBoundary,
  name: "second scenario with longer timeout passes",
  run: async (world) => ({ id: world.id, step: 2 }),
  spec: ["fixture.teardown.long-timeout"],
  timeout: 5_000,
  want: () => ({ id: 1, step: 2 }),
});
