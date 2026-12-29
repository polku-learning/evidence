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

const thenable = <T>(value: T): PromiseLike<T> => ({
  then: (onfulfilled) => Promise.resolve(value).then(onfulfilled),
});

const thenableBoundary = mintRuntimeBoundary({
  close: (world) => {
    void world.tag;
    return thenable(undefined);
  },
  kind: "thenable-world",
  open: () => thenable({ tag: "thenable" as const }),
});

let branchToggle = false;
const branchingBoundary = mintRuntimeBoundary({
  close: (world) => {
    void world.kind;
  },
  kind: "branching-world",
  open: () => {
    branchToggle = !branchToggle;
    return branchToggle
      ? Promise.resolve({ kind: "primary" as const, score: 1 })
      : Promise.resolve({ kind: "secondary" as const, score: 2 });
  },
});

const mixedBoundary = mintRuntimeBoundary({
  close: (world) => {
    void world.mode;
  },
  kind: "mixed-world",
  open: () =>
    Math.random() < 0
      ? { mode: "sync" as const, value: 1 }
      : Promise.resolve({ mode: "async" as const, value: 2 }),
});

scenario({
  boundary: thenableBoundary,
  cases: [true, false],
  name: "accepts branching Promise<A> | Promise<B> unions in scenario",
  run: (world, ok) =>
    ok
      ? Promise.resolve({ outcome: "ok" as const, tag: world.tag, value: 1 })
      : Promise.resolve({ code: "E_FAIL" as const, outcome: "err" as const, tag: world.tag }),
  spec: ["evidence.scenario.promise-union"],
  want: (ok) =>
    ok
      ? { outcome: "ok", tag: "thenable", value: 1 }
      : { code: "E_FAIL", outcome: "err", tag: "thenable" },
});

scenario({
  boundary: branchingBoundary,
  cases: [true, false],
  name: "accepts mixed sync and async A | Promise<B> returns in scenario",
  run: (world, fast) =>
    fast
      ? { cached: true as const, kind: world.kind, score: world.score }
      : Promise.resolve({ cached: false as const, kind: world.kind, score: world.score }),
  spec: ["evidence.scenario.mixed-sync-async"],
  want: (fast) =>
    fast
      ? { cached: true, kind: "primary", score: 1 }
      : { cached: false, kind: "primary", score: 1 },
});

scenario({
  boundary: mixedBoundary,
  name: "accepts PromiseLike<T> thenables in scenario",
  run: (world) => thenable({ mode: world.mode, value: world.value }),
  spec: ["evidence.scenario.thenable"],
  want: () => ({ mode: "async", value: 2 }),
});

const customDialect = createDialect<
  | "dialect.promise-union"
  | "dialect.mixed-sync-async"
  | "dialect.thenable"
>();

customDialect.scenario({
  boundary: memoryBoundary,
  cases: [true, false],
  name: "accepts branching Promise<A> | Promise<B> unions in createDialect().scenario",
  run: (world, ok) =>
    ok
      ? world.put("d-ok", 7).then((value) => ({ outcome: "ok" as const, value }))
      : Promise.resolve({ outcome: "err" as const, reason: "denied" as const }),
  spec: ["dialect.promise-union"],
  want: (ok) =>
    ok
      ? { outcome: "ok", value: 7 }
      : { outcome: "err", reason: "denied" },
});

customDialect.scenario({
  boundary: memoryBoundary,
  cases: [true, false],
  name: "accepts mixed sync and async A | Promise<B> returns in createDialect().scenario",
  run: (world, syncPath) =>
    syncPath
      ? { source: "cache" as const, value: 3 }
      : world.put("d-async", 9).then((value) => ({ source: "store" as const, value })),
  spec: ["dialect.mixed-sync-async"],
  want: (syncPath) =>
    syncPath
      ? { source: "cache", value: 3 }
      : { source: "store", value: 9 },
});

customDialect.scenario({
  boundary: thenableBoundary,
  name: "accepts PromiseLike<T> thenables in createDialect().scenario",
  run: (world) => thenable({ tag: world.tag }),
  spec: ["dialect.thenable"],
  want: () => ({ tag: "thenable" }),
});
