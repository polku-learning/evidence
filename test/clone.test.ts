import * as fc from "fast-check";
import { deepClone, prepareCase } from "../src/compare.ts";
import { mintRuntimeBoundary } from "../src/harness.ts";
import { arb, property, scenario } from "../src/index.ts";

const cloneBoundary = mintRuntimeBoundary({
  kind: "clone-test",
  open: () => ({ ok: true }),
});

class Counter {
  public items: number[];

  public constructor(public value: number, items: number[] = []) {
    this.items = items;
  }

  public bump(delta: number): number {
    this.value += delta;
    this.items.push(this.value);
    return this.value;
  }
}

class PrivateSecret {
  #secret: number;

  public constructor(secret: number) {
    this.#secret = secret;
  }

  public read(): number {
    return this.#secret;
  }

  public bump(delta: number): number {
    this.#secret += delta;
    return this.#secret;
  }

  public [fc.cloneMethod](): PrivateSecret {
    return new PrivateSecret(this.#secret);
  }
}

class CustomError extends Error {
  public code: number;

  public constructor(message: string, code: number, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "CustomError";
    this.code = code;
  }
}

const TAG = Symbol("tag");
const NESTED = Symbol("nested");

// 1. Direct functions in cases
property({
  cases: [(n: number) => n + 1, (n: number) => n * 2],
  name: "accepts function inputs directly without DataCloneError",
  run: (fn) => ({ result: fn(5) }),
  spec: ["evidence.clone.functions"],
  want: (fn) => ({ result: fn(5) }),
});

// 2. Direct symbols in cases
property({
  cases: [Symbol("alpha"), Symbol("beta")],
  name: "accepts symbol inputs directly without DataCloneError",
  run: (sym) => ({ description: sym.description ?? "" }),
  spec: ["evidence.clone.symbols"],
  want: (sym) => ({ description: sym.description ?? "" }),
});

// 3. Callback objects in cases
property({
  cases: [
    { delta: 3, transform: (n: number) => n + 3 },
    { delta: 10, transform: (n: number) => n + 10 },
  ],
  name: "preserves callbacks inside objects while isolating data fields",
  run: (cfg) => {
    const out = cfg.transform(4);
    cfg.delta = -1;
    return { out };
  },
  spec: ["evidence.clone.callbacks"],
  want: (cfg) => ({ out: 4 + cfg.delta }),
});

// 4. Class instances in cases (prototype, instanceof, methods, mutation isolation)
property({
  cases: [new Counter(1, [1]), new Counter(10, [10])],
  name: "preserves class prototypes and isolates public field mutations in cases",
  run: (counter) => ({
    bumped: counter.bump(5),
    isInstance: counter instanceof Counter,
    itemCount: counter.items.length,
  }),
  spec: ["evidence.clone.class-cases"],
  want: (counter) => ({
    bumped: counter.value + 5,
    isInstance: counter instanceof Counter,
    itemCount: counter.items.length + 1,
  }),
});

// 5. Class instances in arb
property({
  arb: arb.integer({ max: 500, min: -500 }).map((n) => new Counter(n, [n])),
  name: "preserves class prototypes and isolates mutations in arb",
  run: (counter) => ({
    bumped: counter.bump(2),
    isInstance: counter instanceof Counter,
  }),
  spec: ["evidence.clone.class-arb"],
  want: (counter) => ({
    bumped: counter.value + 2,
    isInstance: counter instanceof Counter,
  }),
});

// 6. Symbol-keyed objects (preserving symbol keys and isolating nested mutations)
property({
  cases: [
    { [NESTED]: { count: 1 }, [TAG]: "first" },
    { [NESTED]: { count: 4 }, [TAG]: "second" },
  ],
  name: "preserves symbol keys and isolates nested mutations under symbol keys",
  run: (obj) => {
    obj[NESTED].count += 1;
    return { count: obj[NESTED].count, tag: obj[TAG] };
  },
  spec: ["evidence.clone.symbol-keys"],
  want: (obj) => ({ count: obj[NESTED].count + 1, tag: obj[TAG] }),
});

// 7. arb.scheduler() in scenario
scenario({
  arb: arb.scheduler(),
  boundary: cloneBoundary,
  name: "supports arb.scheduler() via fc.cloneMethod without DataCloneError",
  run: async (_world, s) => {
    const order: string[] = [];
    const p1 = s.schedule(Promise.resolve("a")).then((v) => {
      order.push(v);
    });
    const p2 = s.schedule(Promise.resolve("b")).then((v) => {
      order.push(v);
    });
    await s.waitAll();
    await Promise.all([p1, p2]);
    return { count: order.length, sorted: [...order].sort() };
  },
  spec: ["evidence.clone.scheduler"],
  want: (s) => ({ count: s.count() + 2, sorted: ["a", "b"] }),
});

// 8. arb.commands() in property
class AddCommand implements fc.Command<{ total: number }, { total: number }> {
  public constructor(private readonly amount: number) {}

  public check(): boolean {
    return true;
  }

  public run(model: { total: number }, real: { total: number }): void {
    model.total += this.amount;
    real.total += this.amount;
  }

  public toString(): string {
    return `add(${this.amount})`;
  }
}

property({
  arb: arb.commands(
    [arb.integer({ max: 50, min: 1 }).map((n) => new AddCommand(n))],
    { size: "+1" }
  ),
  name: "supports arb.commands() in property with isolated fc.cloneMethod copies",
  run: (cmds) => {
    const model = { total: 0 };
    const real = { total: 0 };
    arb.modelRun(() => ({ model, real }), cmds);
    return { match: model.total === real.total, total: real.total };
  },
  spec: ["evidence.clone.commands-property"],
  want: (cmds) => {
    const model = { total: 0 };
    const real = { total: 0 };
    arb.modelRun(() => ({ model, real }), cmds);
    return { match: true, total: model.total };
  },
});

// 9. arb.commands() in scenario
scenario({
  arb: arb.commands(
    [arb.integer({ max: 50, min: 1 }).map((n) => new AddCommand(n))],
    { size: "+1" }
  ),
  boundary: cloneBoundary,
  name: "supports arb.commands() in scenario with isolated fc.cloneMethod copies",
  run: async (_world, cmds) => {
    const model = { total: 0 };
    const real = { total: 0 };
    arb.modelRun(() => ({ model, real }), cmds);
    return { total: real.total };
  },
  spec: ["evidence.clone.commands-scenario"],
  want: (cmds) => {
    const model = { total: 0 };
    const real = { total: 0 };
    arb.modelRun(() => ({ model, real }), cmds);
    return { total: model.total };
  },
});

// 10. Custom fc.cloneMethod class with #private fields
property({
  cases: [new PrivateSecret(7), new PrivateSecret(20)],
  name: "honors custom fc.cloneMethod for classes with #private fields",
  run: (secret) => ({ value: secret.bump(3) }),
  spec: ["evidence.clone.private-fields"],
  want: (secret) => ({ value: secret.read() + 3 }),
});

// 11. Built-in mutable containers: Map, Set, Date, RegExp, ArrayBuffer, TypedArray, DataView, Error, URL
property({
  cases: [
    {
      buf: new Uint8Array([1, 2, 3]),
      date: new Date("2026-01-01T00:00:00.000Z"),
      err: new CustomError("boom", 500, { detail: [1] }),
      map: new Map<string, { n: number }>([["a", { n: 1 }]]),
      regex: /ab/gu,
      set: new Set<number>([1, 2]),
      url: new URL("https://example.test/a?x=1"),
    },
    {
      buf: new Uint8Array([4, 5, 6]),
      date: new Date("2026-06-15T12:00:00.000Z"),
      err: new CustomError("oops", 404, { detail: [2] }),
      map: new Map<string, { n: number }>([["a", { n: 9 }]]),
      regex: /cd/gu,
      set: new Set<number>([3, 4]),
      url: new URL("https://example.test/b?x=2"),
    },
  ],
  name: "isolates mutations across built-in mutable containers",
  run: (input) => {
    input.buf[0] = 99;
    input.date.setUTCFullYear(2099);
    const entry = input.map.get("a");
    if (entry) entry.n += 10;
    input.map.set("extra", { n: 0 });
    input.set.add(999);
    input.regex.lastIndex = 5;
    input.url.pathname = "/mutated";
    (input.err.cause as { detail: number[] }).detail.push(99);
    return {
      buf0: input.buf[0],
      errCode: input.err.code,
      errInstance: input.err instanceof CustomError,
      mapSize: input.map.size,
      setSize: input.set.size,
      urlPath: input.url.pathname,
      year: input.date.getUTCFullYear(),
    };
  },
  spec: ["evidence.clone.builtins"],
  want: (input) => ({
    buf0: 99,
    errCode: input.err.code,
    errInstance: input.err instanceof CustomError && (input.err.cause as { detail: number[] }).detail.length === 1,
    mapSize: input.map.size + 1,
    setSize: input.set.size + 1,
    urlPath: "/mutated",
    year: 2099,
  }),
});

// 12. ArrayBuffer, DataView, Buffer, AggregateError, WeakMap, WeakSet
property({
  cases: [1, 2],
  name: "clones ArrayBuffer, DataView, Buffer, AggregateError and passes WeakMap/WeakSet through",
  run: (seed) => {
    const ab = new ArrayBuffer(4);
    const view = new DataView(ab);
    view.setUint8(0, seed);
    const buf = Buffer.from([seed, seed + 1]);
    const agg = new AggregateError([new TypeError(`t-${seed}`)], "multi");
    const key = { k: seed };
    const wm = new WeakMap<object, number>([[key, seed]]);
    const ws = new WeakSet<object>([key]);

    const cloned = deepClone({ ab, agg, buf, view, wm, ws });
    cloned.view.setUint8(0, 255);
    cloned.buf[0] = 255;
    (cloned.agg.errors[0] as Error).message = "mutated";

    return {
      abIsolated: new Uint8Array(ab)[0] === seed,
      aggInstance: cloned.agg instanceof AggregateError,
      aggIsolated: (agg.errors[0] as Error).message === `t-${seed}`,
      bufInstance: Buffer.isBuffer(cloned.buf),
      bufIsolated: buf[0] === seed,
      sharedBufferPreserved: cloned.view.buffer === cloned.ab,
      weakMapPassthrough: cloned.wm === wm && cloned.wm.get(key) === seed,
      weakSetPassthrough: cloned.ws === ws && cloned.ws.has(key),
    };
  },
  spec: ["evidence.clone.binary-and-weak"],
  want: () => ({
    abIsolated: true,
    aggInstance: true,
    aggIsolated: true,
    bufInstance: true,
    bufIsolated: true,
    sharedBufferPreserved: true,
    weakMapPassthrough: true,
    weakSetPassthrough: true,
  }),
});

// 13. Cyclic object graphs
property({
  cases: [1, 2],
  name: "clones cyclic objects, arrays, maps, and sets without infinite recursion",
  run: (n) => {
    interface Node {
      list: unknown[];
      map: Map<string, Node>;
      self?: Node;
      set: Set<Node>;
      value: number;
    }
    const node: Node = { list: [], map: new Map(), set: new Set(), value: n };
    node.self = node;
    node.list.push(node);
    node.map.set("me", node);
    node.set.add(node);

    const copy = deepClone(node);
    copy.value = n + 100;
    return {
      arrayCycle: copy.list[0] === copy,
      distinct: copy !== node,
      mapCycle: copy.map.get("me") === copy,
      origUnchanged: node.value === n,
      selfCycle: copy.self === copy,
      setCycle: copy.set.has(copy),
    };
  },
  spec: ["evidence.clone.cyclic"],
  want: () => ({
    arrayCycle: true,
    distinct: true,
    mapCycle: true,
    origUnchanged: true,
    selfCycle: true,
    setCycle: true,
  }),
});

// 14. Failure diffs print unmutated original input
property({
  cases: [1, 2],
  name: "keeps original input unmutated for assertEvidenceEqual failure diffs",
  run: (n) => {
    const original = { nested: { count: n } };
    const { check, sample } = prepareCase(original, (x) => ({ count: x.nested.count }));
    sample.nested.count = 999;
    let message = "";
    try {
      check({ count: sample.nested.count });
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    return {
      hasOriginalInput: message.includes(`Input: { nested: { count: ${n} } }`),
      originalUnmutated: original.nested.count === n,
    };
  },
  spec: ["evidence.clone.diff-input"],
  want: () => ({
    hasOriginalInput: true,
    originalUnmutated: true,
  }),
});
