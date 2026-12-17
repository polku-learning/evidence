import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import * as fc from "fast-check";

import { cloneInput } from "../src/clone.ts";
import { prepareCase } from "../src/compare.ts";
import { mintRuntimeBoundary } from "../src/harness.ts";
import { arb, property, scenario } from "../src/index.ts";

const noopBoundary = mintRuntimeBoundary({
  kind: "clone-regression",
  open: () => ({ ok: true }),
});

class CounterModel {
  total: number;
  readonly tag: string;

  constructor(total: number, tag: string) {
    this.total = total;
    this.tag = tag;
  }

  increment(by = 1): number {
    this.total += by;
    return this.total;
  }

  describe(): string {
    return `${this.tag}:${this.total}`;
  }
}

class PrivateCounter {
  #count: number;

  constructor(count: number) {
    this.#count = count;
  }

  inc(): number {
    this.#count += 1;
    return this.#count;
  }

  read(): number {
    return this.#count;
  }

  [fc.cloneMethod](): PrivateCounter {
    return new PrivateCounter(this.#count);
  }
}

class CustomError extends Error {
  readonly code: number;

  constructor(message: string, code: number, options?: ErrorOptions) {
    super(message, options);
    this.name = "CustomError";
    this.code = code;
  }
}

// 1. Model-based testing helpers: arb.commands + arb.modelRun in property()
type CounterState = { count: number };

class SyncAddCommand implements fc.Command<CounterState, CounterState> {
  readonly delta: number;
  constructor(delta: number) {
    this.delta = delta;
  }
  check(): boolean {
    return true;
  }
  run(m: CounterState, r: CounterState): void {
    m.count += this.delta;
    r.count += this.delta;
  }
  toString(): string {
    return `SyncAdd(${this.delta})`;
  }
}

property({
  arb: arb.commands([arb.integer({ max: 50, min: 1 }).map((n) => new SyncAddCommand(n))], {
    maxCommands: 5,
  }),
  name: "runs arb.commands with arb.modelRun in property() without DataCloneError",
  run: (cmds) => {
    const model: CounterState = { count: 0 };
    const real: CounterState = { count: 0 };
    arb.modelRun(() => ({ model, real }), cmds);
    return { count: real.count, equal: real.count === model.count };
  },
  seed: 42,
  spec: ["evidence.clone.commands-sync"],
  want: (cmds) => {
    const model: CounterState = { count: 0 };
    const real: CounterState = { count: 0 };
    arb.modelRun(() => ({ model, real }), cmds);
    return { count: model.count, equal: true };
  },
});

// 2. Model-based testing helpers: arb.commands + arb.asyncModelRun in scenario()
class AsyncAddCommand implements fc.AsyncCommand<CounterState, CounterState> {
  readonly delta: number;
  constructor(delta: number) {
    this.delta = delta;
  }
  check(): boolean {
    return true;
  }
  async run(m: CounterState, r: CounterState): Promise<void> {
    await Promise.resolve();
    m.count += this.delta;
    r.count += this.delta;
  }
  toString(): string {
    return `AsyncAdd(${this.delta})`;
  }
}

scenario({
  arb: arb.commands([arb.integer({ max: 50, min: 1 }).map((n) => new AsyncAddCommand(n))], {
    maxCommands: 5,
  }),
  boundary: noopBoundary,
  name: "runs arb.commands with arb.asyncModelRun in scenario() without DataCloneError",
  run: async (_world, cmds) => {
    const model: CounterState = { count: 0 };
    const real: CounterState = { count: 0 };
    await arb.asyncModelRun(() => ({ model, real }), cmds);
    return { count: real.count, equal: real.count === model.count };
  },
  seed: 42,
  spec: ["evidence.clone.commands-async"],
  want: (cmds) => {
    let expected = 0;
    for (const cmd of cmds) {
      expected += (cmd as unknown as { readonly cmd: AsyncAddCommand }).cmd.delta;
    }
    return { count: expected, equal: true };
  },
});

// 3. Model-based testing helpers: arb.scheduler + arb.scheduledModelRun in scenario()
scenario({
  arb: arb.record({
    cmds: arb.commands([arb.integer({ max: 50, min: 1 }).map((n) => new AsyncAddCommand(n))], {
      maxCommands: 4,
    }),
    s: arb.scheduler(),
  }),
  boundary: noopBoundary,
  name: "runs arb.scheduler with arb.scheduledModelRun in scenario() without DataCloneError",
  run: async (_world, { cmds, s }) => {
    const model: CounterState = { count: 0 };
    const real: CounterState = { count: 0 };
    await arb.scheduledModelRun(s, () => ({ model, real }), cmds);
    return { count: real.count, equal: real.count === model.count };
  },
  seed: 42,
  spec: ["evidence.clone.scheduler"],
  want: ({ cmds }) => {
    let expected = 0;
    for (const cmd of cmds) {
      expected += (cmd as unknown as { readonly cmd: AsyncAddCommand }).cmd.delta;
    }
    return { count: expected, equal: true };
  },
});

// 4. Functions, symbols, and bigint inputs in property() and scenario()
const symA = Symbol("alpha");
const symB = Symbol("beta");

property({
  cases: [
    { big: 10n, fn: (n: number) => n + 1, sym: symA },
    { big: 20n, fn: (n: number) => n * 2, sym: symB },
  ],
  name: "passes functions, symbols, and bigints unchanged in property()",
  run: (input) => ({
    big: input.big + 1n,
    called: input.fn(5),
    symDesc: input.sym.description ?? "",
  }),
  spec: ["evidence.clone.fn-sym-bigint"],
  want: (input) => ({
    big: input.big + 1n,
    called: input.fn(5),
    symDesc: input.sym.description ?? "",
  }),
});

scenario({
  boundary: noopBoundary,
  cases: [
    { fn: (s: string) => s.toUpperCase(), sym: symA },
    { fn: (s: string) => s.toLowerCase(), sym: symB },
  ],
  name: "passes functions and symbols unchanged in scenario()",
  run: async (_world, input) => ({
    out: input.fn("AbC"),
    sameSym: input.sym === symA || input.sym === symB,
  }),
  spec: ["evidence.clone.scenario-fn-sym"],
  want: (input) => ({
    out: input.fn("AbC"),
    sameSym: true,
  }),
});

// 5. URL and URLSearchParams with isolation
const originalUrls = [
  new URL("https://example.com/a?x=1"),
  new URL("https://example.com/b?x=2"),
] as const;

property({
  cases: [originalUrls[0], originalUrls[1]],
  name: "clones URL instances with intact prototype and mutation isolation",
  run: (u) => {
    const isUrl = u instanceof URL;
    u.searchParams.set("mutated", "yes");
    return {
      hasMutated: u.searchParams.get("mutated") === "yes",
      isUrl,
      pathname: u.pathname,
    };
  },
  spec: ["evidence.clone.url"],
  want: (u) => ({
    hasMutated: true,
    isUrl: u instanceof URL && u.searchParams.get("mutated") === null,
    pathname: u.pathname,
  }),
});

property({
  cases: [new URLSearchParams("a=1&a=2&b=3"), new URLSearchParams("k=v")],
  name: "clones URLSearchParams instances preserving duplicates and isolation",
  run: (params) => {
    const isParams = params instanceof URLSearchParams;
    const before = params.toString();
    params.append("extra", "1");
    return { before, isParams, mutated: params.has("extra") };
  },
  spec: ["evidence.clone.url-search-params"],
  want: (params) => ({
    before: params.toString(),
    isParams: params instanceof URLSearchParams && !params.has("extra"),
    mutated: true,
  }),
});

// 6. Class instances, private #fields via fc.cloneMethod, and null-prototype objects
const originalCounters = [new CounterModel(10, "a"), new CounterModel(20, "b")] as const;

property({
  cases: [originalCounters[0], originalCounters[1]],
  name: "clones class instances with intact prototype, methods, and isolation",
  run: (c) => {
    const isInstance = c instanceof CounterModel;
    c.increment(5);
    return {
      described: c.describe(),
      isInstance,
      originalUntouched: originalCounters[0].total === 10 && originalCounters[1].total === 20,
    };
  },
  spec: ["evidence.clone.class-instance"],
  want: (c) => ({
    described: `${c.tag}:${c.total + 5}`,
    isInstance: c instanceof CounterModel,
    originalUntouched: true,
  }),
});

property({
  cases: [new PrivateCounter(1), new PrivateCounter(10)],
  name: "clones custom classes with ES private #fields via fc.cloneMethod",
  run: (c) => ({
    afterInc: c.inc(),
    isInstance: c instanceof PrivateCounter,
  }),
  spec: ["evidence.clone.private-fields"],
  want: (c) => ({
    afterInc: c.read() + 1,
    isInstance: c instanceof PrivateCounter,
  }),
});

const makeNullProto = (k: string, v: number): Record<string, number> =>
  Object.assign(Object.create(null) as Record<string, number>, { [k]: v });

property({
  cases: [makeNullProto("x", 1), makeNullProto("y", 2)],
  name: "preserves null prototype for Object.create(null) cases",
  run: (obj) => {
    const protoIsNull = Object.getPrototypeOf(obj) === null;
    obj.mutated = 99;
    return { keys: Object.keys(obj).sort(), protoIsNull };
  },
  spec: ["evidence.clone.null-proto-cases"],
  want: (obj) => ({
    keys: [...Object.keys(obj), "mutated"].sort(),
    protoIsNull: Object.getPrototypeOf(obj) === null && !("mutated" in obj),
  }),
});

property({
  arb: arb.object({ maxDepth: 2, maxKeys: 3, withNullPrototype: true }),
  name: "preserves null prototypes from arb.object({ withNullPrototype: true }) in property()",
  run: (obj) => ({
    isNullProto: Object.getPrototypeOf(obj) === null,
    keyCount: Object.keys(obj).length,
  }),
  seed: 123,
  spec: ["evidence.clone.null-proto-arb"],
  want: (obj) => ({
    isNullProto: Object.getPrototypeOf(obj) === null,
    keyCount: Object.keys(obj).length,
  }),
});

scenario({
  arb: arb.object({ maxDepth: 2, maxKeys: 3, withNullPrototype: true }),
  boundary: noopBoundary,
  name: "preserves null prototypes from arb.object({ withNullPrototype: true }) in scenario()",
  run: async (_world, obj) => ({
    isNullProto: Object.getPrototypeOf(obj) === null,
    keyCount: Object.keys(obj).length,
  }),
  seed: 123,
  spec: ["evidence.clone.null-proto-scenario"],
  want: (obj) => ({
    isNullProto: Object.getPrototypeOf(obj) === null,
    keyCount: Object.keys(obj).length,
  }),
});

// 7. Standard built-ins: Date, RegExp, Map, Set, ArrayBuffer, DataView, TypedArrays, Error
property({
  cases: [1, 2],
  name: "clones standard built-ins (Date, RegExp, Map, Set, ArrayBuffer, DataView, TypedArrays, Error) with isolation",
  run: (n) => {
    const date = new Date(1_700_000_000_000 + n * 1000);
    const regex = /foo(\d+)/gu;
    regex.lastIndex = 3;

    const mapKey = { id: n };
    const map = new Map<object, Set<number>>([[mapKey, new Set([n, n + 1])]]);

    const ab = new ArrayBuffer(8);
    const dv = new DataView(ab, 0, 8);
    dv.setInt32(0, n * 100);
    const u8 = new Uint8Array(ab, 4, 4);
    u8[0] = n;
    const buf = Buffer.from([n, n + 1, n + 2]);

    const rootCause = new Error("root");
    const customErr = new CustomError(`fail-${n}`, 500 + n, { cause: rootCause });
    const aggErr = new AggregateError([new TypeError("t")], `agg-${n}`);

    const bundle = { ab, aggErr, buf, customErr, date, dv, map, regex, u8 };
    const { sample, check } = prepareCase(bundle, (expected) => ({
      aggCount: expected.aggErr.errors.length,
      aggIsAggregate: expected.aggErr instanceof AggregateError,
      bufByte: expected.buf[0] ?? -1,
      bufIsBuffer: Buffer.isBuffer(expected.buf),
      causeMsg: (expected.customErr.cause as Error).message,
      dateMs: expected.date.getTime(),
      dvVal: expected.dv.getInt32(0),
      errCode: expected.customErr.code,
      errIsCustom: expected.customErr instanceof CustomError,
      mapSize: expected.map.size,
      regexLastIndex: expected.regex.lastIndex,
      u8Byte: expected.u8[0] ?? -1,
    }));

    // Mutate sample aggressively to verify isolation
    sample.date.setTime(0);
    sample.regex.lastIndex = 0;
    sample.map.clear();
    sample.dv.setInt32(0, 999);
    sample.u8[0] = 255;
    sample.buf[0] = 255;
    sample.aggErr.errors.push(new Error("extra"));

    const clonedSample = cloneInput(bundle);
    const result = {
      aggCount: clonedSample.aggErr.errors.length,
      aggIsAggregate: clonedSample.aggErr instanceof AggregateError,
      bufByte: clonedSample.buf[0] ?? -1,
      bufIsBuffer: Buffer.isBuffer(clonedSample.buf),
      causeMsg: (clonedSample.customErr.cause as Error).message,
      dateMs: clonedSample.date.getTime(),
      dvVal: clonedSample.dv.getInt32(0),
      errCode: clonedSample.customErr.code,
      errIsCustom: clonedSample.customErr instanceof CustomError,
      mapSize: clonedSample.map.size,
      regexLastIndex: clonedSample.regex.lastIndex,
      u8Byte: clonedSample.u8[0] ?? -1,
    };
    check(result);
    return {
      dateIntact: bundle.date.getTime() === 1_700_000_000_000 + n * 1000,
      dvIntact: bundle.dv.getInt32(0) === n * 100,
      mapIntact: bundle.map.size === 1,
      sharedBufferClonedTogether: clonedSample.dv.buffer === clonedSample.u8.buffer && clonedSample.dv.buffer !== bundle.ab,
    };
  },
  spec: ["evidence.clone.builtins"],
  want: () => ({
    dateIntact: true,
    dvIntact: true,
    mapIntact: true,
    sharedBufferClonedTogether: true,
  }),
});

// 8. Cyclic objects, cyclic arrays, cyclic Map/Set, and symbol-keyed properties
property({
  cases: [1, 2],
  name: "clones cyclic graphs, nested Map/Set, and symbol-keyed descriptors without stack overflow or lost keys",
  run: (n) => {
    const symKey = Symbol("secret");
    interface CyclicNode {
      readonly arr: unknown[];
      readonly map: Map<unknown, unknown>;
      readonly set: Set<unknown>;
      self?: CyclicNode;
      value: number;
      [symKey]?: { nested: number };
    }
    const node: CyclicNode = {
      arr: [],
      map: new Map(),
      set: new Set(),
      value: n,
    };
    node.self = node;
    node.arr.push(node);
    node.map.set(node, node);
    node.set.add(node);
    Object.defineProperty(node, symKey, {
      configurable: true,
      enumerable: false,
      value: { nested: n * 10 },
      writable: true,
    });

    const cloned = cloneInput(node);
    cloned.value = 999;
    const clonedSymVal = cloned[symKey];
    if (clonedSymVal) clonedSymVal.nested = -1;

    return {
      arrCyclic: cloned.arr[0] === cloned,
      distinctFromSource: cloned !== node,
      mapCyclic: cloned.map.get(cloned) === cloned,
      nonEnumPreserved: Object.getOwnPropertyDescriptor(cloned, symKey)?.enumerable === false,
      selfCyclic: cloned.self === cloned,
      setCyclic: cloned.set.has(cloned),
      sourceIntact: node.value === n && node[symKey]?.nested === n * 10,
    };
  },
  spec: ["evidence.clone.cycles-and-symbols"],
  want: () => ({
    arrCyclic: true,
    distinctFromSource: true,
    mapCyclic: true,
    nonEnumPreserved: true,
    selfCyclic: true,
    setCyclic: true,
    sourceIntact: true,
  }),
});

// 9. walk() regression test covering functions, symbols, URL, class instances, Object.create(null), and isolation
property({
  cases: ["walk-clone-1", "walk-clone-2"],
  name: "walk() clones functions, symbols, URL, class instances, and null-prototype objects with isolation",
  run: () => {
    const root = path.resolve(import.meta.dirname, "..");
    const distPlaywright = path.join(root, "dist", "playwright.js");
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-walk-clone-"));
    try {
      mkdirSync(path.join(dir, "node_modules", "@playwright", "test"), { recursive: true });
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        path.join(dir, "node_modules", "@playwright", "test", "package.json"),
        '{"name":"@playwright/test","main":"index.cjs"}\n'
      );
      writeFileSync(
        path.join(dir, "node_modules", "@playwright", "test", "index.cjs"),
        [
          "const registered = [];",
          "exports.test = (title, fn) => { registered.push({ title, fn }); };",
          "exports.expect = () => ({});",
          "exports.__runAll = async () => {",
          "  for (const item of registered) {",
          "    await item.fn({ page: {} }, { setTimeout() {} });",
          "  }",
          "  return registered.length;",
          "};",
        ].join("\n")
      );
      const runnerFile = path.join(dir, "run.mjs");
      writeFileSync(
        runnerFile,
        [
          `import { createRequire } from "node:module";`,
          `import { walk } from ${JSON.stringify(distPlaywright)};`,
          `const pw = createRequire(import.meta.url)("@playwright/test");`,
          `class Box { constructor(n) { this.n = n; } bump() { this.n += 1; return this.n; } }`,
          `const sym = Symbol("walk");`,
          `const nullObj = Object.assign(Object.create(null), { k: 1 });`,
          `const url = new URL("https://example.com/walk?a=1");`,
          `walk({`,
          `  spec: ["walk.clone.1"],`,
          `  name: "preserves types and isolates walk cases",`,
          `  cases: [{ box: new Box(5), fn: (x) => x * 2, nullObj, sym, url }],`,
          `  run: async (_ctx, c) => {`,
          `    c.url.searchParams.set("mut", "1");`,
          `    c.nullObj.mut = 2;`,
          `    return {`,
          `      bumped: c.box.bump(),`,
          `      fnOut: c.fn(3),`,
          `      isBox: c.box instanceof Box,`,
          `      isUrl: c.url instanceof URL,`,
          `      nullProto: Object.getPrototypeOf(c.nullObj) === null,`,
          `      symDesc: c.sym.description,`,
          `    };`,
          `  },`,
          `  want: (c) => ({`,
          `    bumped: c.box.n + 1,`,
          `    fnOut: c.fn(3),`,
          `    isBox: c.box instanceof Box,`,
          `    isUrl: c.url instanceof URL && c.url.searchParams.get("mut") === null,`,
          `    nullProto: Object.getPrototypeOf(c.nullObj) === null && !("mut" in c.nullObj),`,
          `    symDesc: c.sym.description,`,
          `  }),`,
          `});`,
          `const count = await pw.__runAll();`,
          `console.log("WALK_OK:" + count);`,
        ].join("\n")
      );
      const res = spawnSync(process.execPath, [runnerFile], { cwd: dir, encoding: "utf8" });
      return {
        exitZero: res.status === 0,
        ranWalk: (res.stdout ?? "").includes("WALK_OK:1"),
      };
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  },
  spec: ["evidence.clone.walk"],
  timeout: 15_000,
  want: () => ({
    exitZero: true,
    ranWalk: true,
  }),
});
