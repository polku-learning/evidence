import { arb, createDialect, scenario } from "../src/index.js";
import { mintRuntimeBoundary } from "../src/harness.js";

type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : never;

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
  arb: arb.integer({ max: 50, min: 1 }),
  boundary: memoryBoundary,
  name: "accepts seed on arb scenario",
  run: async (world, n) => ({
    openCount: world.openCalls(),
    stored: await world.put(`s-${n}`, n * 3),
  }),
  seed: 42,
  spec: ["evidence.scenario.arb.seed"],
  want: (n) => ({
    openCount: 1,
    stored: n * 3,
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

const roleCases = [{ role: "admin" }, { role: "user" }] as const;
type RoleCase = { readonly role: "admin" } | { readonly role: "user" };

scenario({
  boundary: memoryBoundary,
  cases: roleCases,
  name: "accepts as const case table and infers readonly literal union",
  run: async (world, x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return {
      role: x.role,
      stored: await world.put(`role-${x.role}`, x.role.length),
    };
  },
  spec: ["evidence.scenario.const-cases"],
  want: (x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return {
      role: x.role,
      stored: x.role.length,
    };
  },
});

scenario({
  boundary: memoryBoundary,
  cases: [1, "a"],
  name: "accepts inline mixed literal tuple cases",
  run: async (world, x) => {
    const _check: AssertEqual<typeof x, string | number> = true;
    void _check;
    return {
      stored: await world.put(`mixed-${String(x)}`, typeof x === "number" ? x : x.length),
      text: String(x),
    };
  },
  spec: ["evidence.scenario.mixed-cases"],
  want: (x) => ({
    stored: typeof x === "number" ? x : x.length,
    text: String(x),
  }),
});

scenario({
  boundary: memoryBoundary,
  cases: [{ kind: "a", a: 1 }, { kind: "b", b: "x" }],
  name: "accepts inline disjoint object cases",
  run: async (world, x) => ({
    stored: await world.put(`disjoint-${x.kind}`, "a" in x ? x.a : x.b.length),
    value: "a" in x ? String(x.a) : x.b,
  }),
  spec: ["evidence.scenario.disjoint-cases"],
  want: (x) => ({
    stored: "a" in x ? x.a : x.b.length,
    value: "a" in x ? String(x.a) : x.b,
  }),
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

const pre: (expectTruthy: boolean) => asserts expectTruthy = arb.pre;

scenario({
  arb: arb.integer({ max: 200, min: 1 }),
  boundary: memoryBoundary,
  name: "records distinct inputs across arb.pre rejections in scenario run",
  run: async (world, n) => {
    pre(n % 2 === 0);
    return {
      openCount: world.openCalls(),
      stored: await world.put(`pre-run-${n}`, n / 2),
    };
  },
  seed: 42,
  spec: ["evidence.scenario.arb.pre.run"],
  want: (n) => ({
    openCount: 1,
    stored: n / 2,
  }),
});

scenario({
  arb: arb.integer({ max: 200, min: 1 }),
  boundary: memoryBoundary,
  name: "records distinct inputs across arb.pre rejections in scenario want",
  run: async (world, n) => ({
    openCount: world.openCalls(),
    stored: await world.put(`pre-want-${n}`, n / 2),
  }),
  seed: 42,
  spec: ["evidence.scenario.arb.pre.want"],
  want: (n) => {
    pre(n % 2 === 0);
    return {
      openCount: 1,
      stored: n / 2,
    };
  },
});

const snapshotBoundary = mintRuntimeBoundary({
  kind: "scenario-snapshot",
  open: () => ({ ok: true }),
});

const mutableScenarioCases: [string, ...string[]] = ["first", "second"];
const observedScenarioCases: string[] = [];

scenario({
  boundary: snapshotBoundary,
  cases: mutableScenarioCases,
  name: "snapshots finite scenario cases at registration so clearing the caller array cannot drop executions",
  run: async (_world, label) => {
    observedScenarioCases.push(label);
    return { label, seenCount: observedScenarioCases.length };
  },
  spec: ["evidence.scenario.cases-snapshot"],
  want: (label) => ({ label, seenCount: label === "first" ? 1 : 2 }),
});

mutableScenarioCases.splice(0, mutableScenarioCases.length);

scenario({
  boundary: snapshotBoundary,
  cases: [1, 2],
  name: "timeout 0 disables custom deadline in scenario cases",
  run: async (_world, n, signal) => ({ aborted: signal.aborted, n }),
  spec: ["evidence.scenario.timeout-zero-cases"],
  timeout: 0,
  want: (n) => ({ aborted: false, n }),
});

scenario({
  arb: arb.integer({ max: 1000, min: 1 }),
  boundary: snapshotBoundary,
  name: "timeout 0 disables custom deadline and fast-check interrupt in scenario arb",
  run: async (_world, n, signal) => ({ aborted: signal.aborted, n }),
  spec: ["evidence.scenario.timeout-zero-arb"],
  timeout: 0,
  want: (n) => ({ aborted: false, n }),
});
