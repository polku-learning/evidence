import { mintRuntimeBoundary } from "../src/harness.js";
import { arb, scenario } from "../src/index.js";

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

scenario({
  boundary: memoryBoundary,
  cases: [
    { key: "alpha", value: 1 },
    { key: "beta", value: 2 },
  ],
  name: "accepts ReadonlyMap and ReadonlySet with nested readonly values in scenario",
  run: async (world, item): Promise<{
    records: Map<string, { values: number[] }>;
    keys: Set<{ label: string; tags: string[] }>;
  }> => {
    const stored = await world.put(item.key, item.value);
    return {
      keys: new Set([{ label: item.key, tags: [item.key] }]),
      records: new Map([[item.key, { values: [stored] }]]),
    };
  },
  spec: ["evidence.scenario.collections"],
  want: (item): {
    readonly records: ReadonlyMap<string, { readonly values: readonly number[] }>;
    readonly keys: ReadonlySet<{ readonly label: string; readonly tags: readonly string[] }>;
  } => ({
    keys: new Set([{ label: item.key, tags: [item.key] } as const]),
    records: new Map([[item.key, { values: [item.value] } as const]]),
  }),
});
