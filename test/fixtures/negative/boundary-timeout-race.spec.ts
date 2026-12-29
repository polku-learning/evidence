import { afterAll, describe } from "vitest";
import { getController } from "../../../src/boundary-store.js";
import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

let openCalls = 0;
let rejectFirstOpen: ((err: Error) => void) | undefined;
const closedIds: number[] = [];
let activeCountBefore = -1;
let activeCountAfter = -1;

const sharedBoundary = mintRuntimeBoundary({
  close: (world: { readonly id: number }) => {
    closedIds.push(world.id);
  },
  kind: "timeout-race-vitest",
  open: () => {
    openCalls += 1;
    const id = openCalls;
    if (id === 1) {
      return new Promise<{ readonly id: number }>((_resolve, reject) => {
        rejectFirstOpen = reject;
      });
    }
    return Promise.resolve({ id });
  },
});

const ctrl = getController(sharedBoundary, "timeout-race-vitest");

describe("suite 1 times out during open", () => {
  scenario({
    boundary: sharedBoundary,
    name: "first suite times out waiting for open",
    run: async (world) => ({ id: world.id }),
    spec: ["guard.timeout-race.suite1"],
    timeout: 40,
    want: () => ({ id: 1 }),
  });
});

describe("suite 2 recovers and closes world 2 despite late rejection from suite 1", () => {
  scenario({
    boundary: sharedBoundary,
    name: "second suite stays isolated when first open rejects mid-run",
    run: async (world) => {
      activeCountBefore = ctrl.span?.activeCount ?? 0;
      rejectFirstOpen?.(new Error("late startup rejection"));
      await new Promise((resolve) => setTimeout(resolve, 10));
      activeCountAfter = ctrl.span?.activeCount ?? 0;
      return {
        activeCountAfter,
        activeCountBefore,
        id: world.id,
      };
    },
    spec: ["guard.timeout-race.suite2"],
    timeout: 2_000,
    want: () => ({
      activeCountAfter: 1,
      activeCountBefore: 1,
      id: 2,
    }),
  });
});

afterAll(() => {
  console.log(
    `BOUNDARY_RACE_RESULT=${JSON.stringify({
      activeCountAfter,
      activeCountBefore,
      closedIds,
      finalActiveCount: ctrl.span?.activeCount ?? 0,
    })}`
  );
});
