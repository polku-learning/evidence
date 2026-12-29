import { mintRuntimeBoundary } from "../src/harness.js";
import { arb, createDialect, scenario } from "../src/index.js";

let openCalls = 0;
let closeCalls = 0;

interface MemoryWorld {
  readonly openCalls: () => number;
  readonly put: (key: string, value: number) => Promise<number>;
  readonly failAsync: () => Promise<number>;
}

const memoryBoundary = mintRuntimeBoundary({
  close: async () => {
    closeCalls += 1;
  },
  kind: "memory-db",
  open: async (): Promise<MemoryWorld> => {
    openCalls += 1;
    const store = new Map<string, number>();
    return {
      failAsync: async () => {
        throw new TypeError("boom");
      },
      openCalls: () => openCalls,
      put: async (key, value) => {
        store.set(key, value);
        return store.get(key) ?? -1;
      },
    };
  },
});

scenario({
  boundary: memoryBoundary,
  name: "opens boundary lazily once and injects world",
  run: async (world) => ({
    closeCalls,
    openCount: world.openCalls(),
    stored: await world.put("init", 42),
  }),
  spec: ["evidence.scenario.single"],
  want: () => ({
    closeCalls: 0,
    openCount: 1,
    stored: 42,
  }),
});

scenario({
  boundary: memoryBoundary,
  cases: [
    { key: "a", value: 10 },
    { key: "b", value: 20 },
  ],
  name: "reuses opened boundary across cases in the same file",
  run: async (world, item) => ({
    openCount: world.openCalls(),
    stored: await world.put(item.key, item.value),
  }),
  spec: ["evidence.scenario.cases"],
  want: (item) => ({
    openCount: 1,
    stored: item.value,
  }),
});

scenario({
  arb: arb.integer({ max: 50, min: 1 }),
  boundary: memoryBoundary,
  name: "runs async property over runtime boundary with arb",
  run: async (world, n) => ({
    openCount: world.openCalls(),
    stored: await world.put(`k-${n}`, n * 2),
  }),
  spec: ["evidence.scenario.arb"],
  want: (n) => ({
    openCount: 1,
    stored: n * 2,
  }),
});

scenario({
  boundary: memoryBoundary,
  name: "captures async rejections as tagged evidence",
  run: async (world) => {
    try {
      return { outcome: "returned", value: await world.failAsync() };
    } catch (err) {
      return {
        message: err instanceof Error ? err.message : "",
        name: err instanceof Error ? err.name : "unknown",
        outcome: "threw",
      };
    }
  },
  spec: ["evidence.scenario.reject"],
  want: () => ({
    message: "boom",
    name: "TypeError",
    outcome: "threw",
  }),
});

scenario({
  boundary: memoryBoundary,
  cases: [{ rows: [1, 2] }],
  name: "the asynchronous run and want receive separate arrays",
  run: async (_world, input) => ({ rows: input.rows.reverse() }),
  spec: ["evidence.scenario.cases"],
  want: (input) => ({ rows: [...input.rows].reverse() }),
});

const scenarioUnionHelper = (n: number): { readonly n: number; readonly status: "ok" | "err" } => ({
  n,
  status: "ok",
});

const scenarioStringHelper = (n: number): { readonly n: number; readonly status: string } => ({
  n,
  status: "ok",
});

scenario({
  boundary: memoryBoundary,
  cases: [1, 2],
  name: "accepts wider union helper return type in scenario want",
  run: async (_world, n) => ({ n, status: "ok" }),
  spec: ["evidence.scenario.wider-union"],
  want: (n) => scenarioUnionHelper(n),
});

scenario({
  boundary: memoryBoundary,
  cases: [1, 2],
  name: "accepts wider string helper return type in scenario want",
  run: async (_world, n) => ({ n, status: "ok" }),
  spec: ["evidence.scenario.wider-string"],
  want: (n) => scenarioStringHelper(n),
});

const customScenarioDialect = createDialect<"custom.scenario.1">();

customScenarioDialect.scenario({
  boundary: memoryBoundary,
  cases: [1, 2],
  name: "accepts wider union helper return type in createDialect scenario want",
  run: async (_world, n) => ({ n, status: "ok" }),
  spec: ["custom.scenario.1"],
  want: (n) => scenarioUnionHelper(n),
});
