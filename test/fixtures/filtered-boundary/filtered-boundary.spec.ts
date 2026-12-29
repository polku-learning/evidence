import { mintRuntimeBoundary } from "../../../src/harness.js";
import { property, scenario } from "../../../src/index.js";

let openA = 0;
let closeA = 0;
let openB = 0;
let closeB = 0;

const boundaryA = mintRuntimeBoundary({
  close: async () => {
    closeA += 1;
    process.stdout.write(`BOUNDARY_EVENT:closeA:${closeA}\n`);
  },
  kind: "boundary-a",
  open: async () => {
    openA += 1;
    process.stdout.write(`BOUNDARY_EVENT:openA:${openA}\n`);
    return { label: "A", openCount: () => openA };
  },
});

const boundaryB = mintRuntimeBoundary({
  close: async () => {
    closeB += 1;
    process.stdout.write(`BOUNDARY_EVENT:closeB:${closeB}\n`);
  },
  kind: "boundary-b",
  open: async () => {
    openB += 1;
    process.stdout.write(`BOUNDARY_EVENT:openB:${openB}\n`);
    return { label: "B", openCount: () => openB };
  },
});

property({
  cases: [1, 2],
  name: "pure property test",
  run: (n) => ({ doubled: n * 2 }),
  spec: ["fixture.filtered.property"],
  want: (n) => ({ doubled: n * 2 }),
});

scenario({
  boundary: boundaryA,
  name: "scenario A1",
  run: async (world) => ({
    label: world.label,
    openCount: world.openCount(),
  }),
  spec: ["fixture.filtered.a1"],
  want: () => ({
    label: "A",
    openCount: 1,
  }),
});

scenario({
  boundary: boundaryA,
  name: "scenario A2",
  run: async (world) => ({
    label: world.label,
    openCount: world.openCount(),
  }),
  spec: ["fixture.filtered.a2"],
  want: () => ({
    label: "A",
    openCount: 1,
  }),
});

scenario({
  boundary: boundaryB,
  name: "scenario B1",
  run: async (world) => ({
    label: world.label,
    openCount: world.openCount(),
  }),
  spec: ["fixture.filtered.b1"],
  want: () => ({
    label: "B",
    openCount: 1,
  }),
});

let openFailAttempts = 0;
let closeFailCount = 0;

const failingBoundary = mintRuntimeBoundary({
  close: async () => {
    closeFailCount += 1;
    process.stdout.write(`BOUNDARY_EVENT:closeFail:${closeFailCount}\n`);
  },
  kind: "boundary-fail",
  open: async () => {
    openFailAttempts += 1;
    process.stdout.write(`BOUNDARY_EVENT:openFail:${openFailAttempts}\n`);
    if (openFailAttempts === 1) {
      throw new Error("initial open failed");
    }
    return { attempt: openFailAttempts };
  },
});

scenario({
  boundary: failingBoundary,
  name: "failing open first",
  run: async (world) => ({ attempt: world.attempt }),
  spec: ["fixture.filtered.fail1"],
  want: () => ({ attempt: 1 }),
});

scenario({
  boundary: failingBoundary,
  name: "failing open recovery",
  run: async (world) => ({ attempt: world.attempt }),
  spec: ["fixture.filtered.fail2"],
  want: () => ({ attempt: 2 }),
});
