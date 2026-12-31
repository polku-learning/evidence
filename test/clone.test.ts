import vm from "node:vm";
import { inspect } from "node:util";
import * as fc from "fast-check";
import { deepClone, prepareCase, stableKey } from "../src/compare.js";
import { mintRuntimeBoundary } from "../src/harness.js";
import { arb, property, scenario } from "../src/index.js";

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

const finiteReplayable = (seed: number) => {
  const commands = fc.sample(
    arb.commands([fc.constant(new AddCommand(1))], { maxCommands: 8 }),
    { seed, numRuns: 20 }
  ).find((value) => [...value].length > 0);
  const scheduler = fc.sample(arb.scheduler(), { seed, numRuns: 1 })[0];
  if (commands === undefined || scheduler === undefined) {
    throw new Error("Expected nonempty finite replayable fixture");
  }
  return { seed, commands, scheduler, initialCommandText: commands.toString() };
};
const ownedReplayables = [finiteReplayable(124), finiteReplayable(125)] as const;
const originalsUnchanged = () => ownedReplayables.every(
  ({ commands, scheduler, initialCommandText }) =>
    commands.toString() === initialCommandText && scheduler.report().length === 0
);

property({
  cases: ownedReplayables,
  name: "finite property keeps caller-owned CommandsIterable unmodified",
  run: ({ commands }) => {
    const model = { total: 0 };
    const real = { total: 0 };
    arb.modelRun(() => ({ model, real }), commands);
    return { count: real.total, originalUnchanged: originalsUnchanged() };
  },
  spec: ["evidence.clone.finite-replayables"],
  want: ({ commands }) => ({ count: [...commands].length, originalUnchanged: true }),
});

scenario({
  boundary: cloneBoundary,
  cases: ownedReplayables,
  name: "finite scenario isolates caller-owned CommandsIterable and Scheduler",
  run: async (_world, { commands, scheduler }) => {
    const model = { total: 0 };
    const real = { total: 0 };
    arb.modelRun(() => ({ model, real }), commands);
    const pending = scheduler.schedule(Promise.resolve("done"));
    await scheduler.waitAll();
    return {
      count: real.total,
      scheduled: await pending,
      originalUnchanged: originalsUnchanged(),
    };
  },
  spec: ["evidence.clone.finite-replayables"],
  want: ({ commands }) => ({ count: [...commands].length, scheduled: "done", originalUnchanged: true }),
});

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

// Backing buffers and views can refer to each other through ordinary own properties.
property({
  cases: ["typed-array", "data-view", "buffer"],
  name: "clones cyclic binary views once regardless of the traversal root",
  run: (kind) => {
    const buffer = new ArrayBuffer(8);
    const view = kind === "data-view" ? new DataView(buffer) : kind === "buffer" ? Buffer.from(buffer) : new Uint8Array(buffer);
    new Uint8Array(buffer)[0] = 3;
    Object.defineProperty(buffer, "view", {
      configurable: true,
      enumerable: true,
      value: view,
      writable: true,
    });

    const fromView = deepClone(view);
    const fromBuffer = deepClone(buffer);
    const bufferView: unknown = Reflect.get(fromBuffer, "view");
    const viewFirst = deepClone({ view, buffer });
    const bufferFirst = deepClone({ buffer, view });
    const sampleCase = prepareCase(view, () => ({ sameView: true }), "cases");
    sampleCase.check({ sameView: sampleCase.sample === Reflect.get(sampleCase.sample.buffer, "view") });

    new Uint8Array(viewFirst.view.buffer)[0] = 8;
    return {
      bufferFirst: bufferFirst.view === Reflect.get(bufferFirst.buffer, "view") && bufferFirst.view.buffer === bufferFirst.buffer,
      bufferRoot: ArrayBuffer.isView(bufferView) && bufferView.buffer === fromBuffer,
      copyMutation: new Uint8Array(viewFirst.buffer)[0],
      otherCopyUnchanged: new Uint8Array(bufferFirst.buffer)[0],
      sourceUnchanged: new Uint8Array(buffer)[0],
      viewFirst: viewFirst.view === Reflect.get(viewFirst.buffer, "view") && viewFirst.view.buffer === viewFirst.buffer,
      viewRoot: fromView === Reflect.get(fromView.buffer, "view"),
    };
  },
  spec: ["evidence.clone.cyclic"],
  want: () => ({
    bufferFirst: true,
    bufferRoot: true,
    copyMutation: 8,
    otherCopyUnchanged: 3,
    sourceUnchanged: 3,
    viewFirst: true,
    viewRoot: true,
  }),
});

property({
  cases: [1, 2],
  name: "clones typed-array subclasses without re-running their constructors or detaching their copied backing buffers",
  run: (seed) => {
    let constructorCalls = 0;
    class Pair extends Uint8Array {
      public metadata = { label: "pair" };
      public constructor(a: number, b: number) {
        super([a, b]);
        constructorCalls += 1;
      }
    }
    const view = new Pair(seed, 9);
    const copy = deepClone({ view, buffer: view.buffer });
    copy.view[0] = 11;
    copy.view.metadata.label = "copy";
    Object.defineProperty(view.buffer, "view", { value: view });
    const cyclic = deepClone(view);
    const plain = new Uint8Array([seed, 9]);
    const plainCopy = deepClone({ view: plain, buffer: plain.buffer });
    plainCopy.view[0] = 11;

    return {
      alias: copy.view.buffer === copy.buffer,
      backing: new Uint8Array(copy.buffer)[0],
      constructorCalls,
      cyclicAlias: cyclic === Reflect.get(cyclic.buffer, "view"),
      cyclicPrototype: cyclic instanceof Pair,
      original: view[0],
      originalMetadata: view.metadata.label,
      plainAlias: plainCopy.view.buffer === plainCopy.buffer,
      plainBacking: new Uint8Array(plainCopy.buffer)[0],
      plainOriginal: plain[0],
      prototype: copy.view instanceof Pair,
      secondByte: copy.view[1],
    };
  },
  spec: ["evidence.clone.binary-and-weak"],
  want: (seed) => ({
    alias: true,
    backing: 11,
    constructorCalls: 1,
    cyclicAlias: true,
    cyclicPrototype: true,
    original: seed,
    originalMetadata: "pair",
    plainAlias: true,
    plainBacking: 11,
    plainOriginal: seed,
    prototype: true,
    secondByte: 9,
  }),
});

property({
  cases: ["array-buffer", "shared-array-buffer"],
  name: "clones backing-buffer subclasses without selecting their custom species constructors",
  run: (kind) => {
    let constructorCalls = 0;
    class LabelledBuffer extends ArrayBuffer {
      public label: string;
      public constructor(size: number, label: string) {
        super(size);
        if (!label) throw new Error("label required");
        this.label = label;
        constructorCalls += 1;
      }
    }
    class LabelledSharedBuffer extends SharedArrayBuffer {
      public label: string;
      public constructor(size: number, label: string) {
        super(size);
        if (!label) throw new Error("label required");
        this.label = label;
        constructorCalls += 1;
      }
    }
    const backing = kind === "array-buffer" ? new LabelledBuffer(8, "source") : new LabelledSharedBuffer(8, "source");
    const view = new Uint8Array(backing, 2, 3);
    view.set([7, 8, 9]);
    const copy = deepClone({ view, backing });
    Object.defineProperty(backing, "view", { value: view });
    const cyclic = deepClone(view);
    copy.view[2] = 11;
    copy.backing.label = "copy";

    return {
      alias: copy.view.buffer === copy.backing,
      backingBytes: Array.from(new Uint8Array(copy.backing)),
      constructors: constructorCalls,
      cyclicAlias: cyclic === Reflect.get(cyclic.buffer, "view"),
      original: view[2],
      originalLabel: backing.label,
      prototype: kind === "array-buffer" ? copy.backing instanceof LabelledBuffer : copy.backing instanceof LabelledSharedBuffer,
    };
  },
  spec: ["evidence.clone.binary-and-weak"],
  want: () => ({
    alias: true,
    backingBytes: [0, 0, 7, 8, 11, 0, 0, 0],
    constructors: 1,
    cyclicAlias: true,
    original: 9,
    originalLabel: "source",
    prototype: true,
  }),
});

property({
  cases: ["typed-array", "data-view"],
  name: "clones native view storage while preserving overridden public getter behavior",
  run: (kind) => {
    class LogicalArray extends Uint8Array {
      public displayedBuffer = new ArrayBuffer(1);
    }
    class LogicalDataView extends DataView<ArrayBuffer> {
      public displayedBuffer = new ArrayBuffer(1);
    }
    Object.defineProperties(LogicalArray.prototype, {
      buffer: { get(this: LogicalArray) { return this.displayedBuffer; } },
      byteOffset: { get() { return 1; } },
      byteLength: { get() { return 2; } },
      length: { get() { return 2; } },
    });
    Object.defineProperties(LogicalDataView.prototype, {
      buffer: { get(this: LogicalDataView) { return this.displayedBuffer; } },
      byteOffset: { get() { return 1; } },
      byteLength: { get() { return 2; } },
    });
    const backing = new ArrayBuffer(8);
    const view = kind === "typed-array" ? new LogicalArray(backing, 2, 3) : new LogicalDataView(backing, 2, 3);
    if (view instanceof DataView) view.setUint8(2, 9);
    else view[2] = 9;
    const copy = deepClone({ view, backing });
    const last = copy.view instanceof DataView ? copy.view.getUint8(2) : copy.view[2];
    if (copy.view instanceof DataView) copy.view.setUint8(2, 11);
    else copy.view[2] = 11;

    return {
      actualLastByte: last,
      publicBuffer: copy.view.buffer === copy.view.displayedBuffer && copy.view.buffer !== copy.backing,
      publicByteLength: copy.view.byteLength,
      publicLength: copy.view instanceof DataView ? copy.view.byteLength : copy.view.length,
      publicOffset: copy.view.byteOffset,
      displayedBufferIsolated: copy.view.displayedBuffer !== view.displayedBuffer,
      copiedBackingByte: new Uint8Array(copy.backing)[4],
      originalBackingByte: new Uint8Array(backing)[4],
      prototype: kind === "typed-array" ? copy.view instanceof LogicalArray : copy.view instanceof LogicalDataView,
    };
  },
  spec: ["evidence.clone.binary-and-weak"],
  want: () => ({
    actualLastByte: 9,
    publicBuffer: true,
    publicByteLength: 2,
    publicLength: 2,
    publicOffset: 1,
    displayedBufferIsolated: true,
    copiedBackingByte: 11,
    originalBackingByte: 9,
    prototype: true,
  }),
});

property({
  cases: ["array-buffer", "shared-array-buffer"],
  name: "keeps Node Buffer native storage even when the copied backing exposes a logical byteLength",
  run: (kind) => {
    class PayloadBacking extends ArrayBuffer {
      public payloadLength = 8;
    }
    class SharedPayloadBacking extends SharedArrayBuffer {
      public payloadLength = 8;
    }
    Object.defineProperty(PayloadBacking.prototype, "byteLength", {
      get(this: PayloadBacking) { return this.payloadLength; },
    });
    Object.defineProperty(SharedPayloadBacking.prototype, "byteLength", {
      get(this: SharedPayloadBacking) { return this.payloadLength; },
    });
    const backing = kind === "array-buffer" ? new PayloadBacking(8) : new SharedPayloadBacking(8);
    const view = Buffer.from(backing, 4, 4);
    view.set([1, 2, 3, 4]);
    backing.payloadLength = 6;
    const copy = deepClone({ view, backing });
    const hex = copy.view.toString("hex");
    const firstWord = copy.view.readUInt16BE(0);
    copy.view[0] = 9;
    return {
      actualBackingLength: new Uint8Array(copy.backing).length,
      alias: copy.view.buffer === copy.backing,
      bufferBrand: Buffer.isBuffer(copy.view),
      bufferLength: copy.view.length,
      byteOffset: copy.view.byteOffset,
      copiedBackingByte: new Uint8Array(copy.backing)[4],
      firstWord,
      hex,
      originalBackingByte: new Uint8Array(backing)[4],
      publicBackingLength: copy.backing.byteLength,
    };
  },
  spec: ["evidence.clone.binary-and-weak"],
  want: () => ({
    actualBackingLength: 8,
    alias: true,
    bufferBrand: true,
    bufferLength: 4,
    byteOffset: 4,
    copiedBackingByte: 9,
    firstWord: 258,
    hex: "01020304",
    originalBackingByte: 1,
    publicBackingLength: 6,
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
    const { check, sample } = prepareCase(original, (x) => ({ count: x.nested.count }), "cases");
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

// 15. Nested scheduler keys in arb.tuple and arb.record
property({
  cases: [101, 202],
  name: "produces 10 unique stableKey values for 10 samples of tuple and record with nested arb.scheduler()",
  run: (seed) => {
    const tupleSamples = fc.sample(arb.tuple(arb.scheduler(), arb.boolean()), { numRuns: 10, seed });
    const recordSamples = fc.sample(arb.record({ flag: arb.boolean(), s: arb.scheduler() }), { numRuns: 10, seed });

    const tupleKeys = tupleSamples.map((sample) => stableKey(sample));
    const recordKeys = recordSamples.map((sample) => stableKey(sample));

    const firstRecord = recordSamples[0];
    const firstRecordKey = recordKeys[0] ?? "";
    const firstRecordIsNullProto = firstRecord !== undefined && Object.getPrototypeOf(firstRecord) === null;

    return {
      preservesNullProto: !firstRecordIsNullProto || firstRecordKey.startsWith("[Object: null prototype]"),
      recordUniqueCount: new Set(recordKeys).size,
      tupleUniqueCount: new Set(tupleKeys).size,
    };
  },
  spec: ["evidence.clone.nested-scheduler-keys"],
  want: () => ({
    preservesNullProto: true,
    recordUniqueCount: 10,
    tupleUniqueCount: 10,
  }),
});

// 16. scenario() with arb.record({ s: arb.scheduler(), flag: arb.boolean() }) passes MIN_DISTINCT
scenario({
  arb: arb.record({ flag: arb.boolean(), s: arb.scheduler() }),
  boundary: cloneBoundary,
  name: "supports nested arb.scheduler() inside arb.record() in scenario() without RangeError",
  run: async (_world, { flag, s }) => {
    const order: string[] = [];
    const p1 = s.schedule(Promise.resolve("first")).then((v) => {
      order.push(v);
    });
    const p2 = s.schedule(Promise.resolve("second")).then((v) => {
      order.push(v);
    });
    await s.waitAll();
    await Promise.all([p1, p2]);
    return { count: order.length, flag, sorted: [...order].sort() };
  },
  spec: ["evidence.clone.nested-scheduler-scenario"],
  want: ({ flag, s }) => ({ count: s.count() + 2, flag, sorted: ["first", "second"] }),
});

// 17. Nested schedulers in Map, Set, symbol-keyed properties, and class instances
class SchedulerBox {
  public constructor(
    public readonly label: string,
    public readonly scheduler: fc.Scheduler
  ) {}
}

property({
  cases: [303, 404],
  name: "assigns stable distinct keys for schedulers nested in Map, Set, symbol keys, and class instances",
  run: (seed) => {
    const [s1, s2] = fc.sample(arb.scheduler(), { numRuns: 2, seed });
    if (!s1 || !s2) throw new Error("expected 2 scheduler samples");

    const mapKey1 = new Map<unknown, unknown>([[s1, "v"]]);
    const mapKey2 = new Map<unknown, unknown>([[s2, "v"]]);
    const mapVal1 = new Map<unknown, unknown>([["k", s1]]);
    const mapVal2 = new Map<unknown, unknown>([["k", s2]]);
    const set1 = new Set<unknown>([s1, "x"]);
    const set2 = new Set<unknown>([s2, "x"]);
    const sym1 = { [NESTED]: s1, [TAG]: "sym" };
    const sym2 = { [NESTED]: s2, [TAG]: "sym" };
    const box1 = new SchedulerBox("box", s1);
    const box2 = new SchedulerBox("box", s2);

    return {
      boxDistinct: stableKey(box1) !== stableKey(box2),
      boxKeepsClass: stableKey(box1).startsWith("SchedulerBox {"),
      mapKeyDistinct: stableKey(mapKey1) !== stableKey(mapKey2),
      mapValDistinct: stableKey(mapVal1) !== stableKey(mapVal2),
      setDistinct: stableKey(set1) !== stableKey(set2),
      symDistinct: stableKey(sym1) !== stableKey(sym2),
      symKeepsSymbol: /(?<!\[)(\[Symbol\(nested\)\]|Symbol\(nested\)): Symbol\(Scheduler#\d+:[0-9a-f]+\)/.test(stableKey(sym1)),
    };
  },
  spec: ["evidence.clone.nested-scheduler-containers"],
  want: () => ({
    boxDistinct: true,
    boxKeepsClass: true,
    mapKeyDistinct: true,
    mapValDistinct: true,
    setDistinct: true,
    symDistinct: true,
    symKeepsSymbol: true,
  }),
});

// 18. Cyclic graphs, frozen inputs, throwing getters, idempotence, and non-mutation
property({
  cases: [505, 606],
  name: "handles cyclic graphs, frozen inputs, throwing getters, and idempotent stableKey without mutating inputs",
  run: (seed) => {
    const [s1, s2] = fc.sample(arb.scheduler(), { numRuns: 2, seed });
    if (!s1 || !s2) throw new Error("expected 2 scheduler samples");

    // Self-cycle and mutual cycle with a clean sibling subtree
    interface CyclicNode {
      clean: { count: number };
      other?: CyclicNode;
      s?: fc.Scheduler;
      self?: CyclicNode;
    }
    const cleanSibling = { count: 42 };
    const nodeA: CyclicNode = { clean: cleanSibling };
    const nodeB: CyclicNode = { clean: cleanSibling, other: nodeA, s: s1 };
    nodeA.self = nodeA;
    nodeA.other = nodeB;

    const cyclicKey1 = stableKey(nodeA);
    const cyclicKey2 = stableKey(nodeA);

    // Frozen composite input with throwing getter
    let getterCalled = false;
    const frozenObj: Record<string, unknown> = { nested: Object.freeze([s1, true]), s: s2 };
    Object.defineProperty(frozenObj, "danger", {
      enumerable: true,
      get() {
        getterCalled = true;
        throw new Error("getter should not be invoked");
      },
    });
    Object.freeze(frozenObj);

    const frozenKey1 = stableKey(frozenObj);
    const frozenKey2 = stableKey(frozenObj);

    return {
      cyclicHasCircular: cyclicKey1.includes("[Circular"),
      cyclicHasScheduler: cyclicKey1.includes("Scheduler#"),
      cyclicIdempotent: cyclicKey1 === cyclicKey2,
      frozenHasScheduler: frozenKey1.includes("Scheduler#"),
      frozenIdempotent: frozenKey1 === frozenKey2,
      getterNotCalled: !getterCalled,
      schedulerNotMutated: !Object.hasOwn(s1, inspect.custom) && !Object.hasOwn(s2, inspect.custom),
    };
  },
  spec: ["evidence.clone.nested-scheduler-safety"],
  want: () => ({
    cyclicHasCircular: true,
    cyclicHasScheduler: true,
    cyclicIdempotent: true,
    frozenHasScheduler: true,
    frozenIdempotent: true,
    getterNotCalled: true,
    schedulerNotMutated: true,
  }),
});

class TaggedNumber extends Number {
  public readonly tag: string;
  public constructor(value: number, tag: string) {
    super(value);
    this.tag = tag;
  }
}

property({
  cases: [1, 2],
  name: "deepClone preserves native value slots, custom properties, cycles, and subclasses on boxed primitives",
  run: (n) => {
    const numObj = new Number(n * 10);
    const strObj = new String(`v-${n}`);
    const boolObj = new Boolean(n === 1);
    const symObj = Object(Symbol(`s-${n}`)) as object;
    const bigObj = Object(BigInt(n * 7)) as object;

    const custom = new Number(n) as Number & {
      meta: { count: number };
      self?: unknown;
      [TAG]?: string;
      valueOf: () => number;
    };
    custom.meta = { count: n };
    custom.self = custom;
    custom[TAG] = "boxed-sym";
    custom.valueOf = () => 9999;

    const sub = new TaggedNumber(n + 5, "sub-tag");
    const fakeNum = Object.assign(Object.create(Number.prototype) as Record<string, unknown>, {
      label: `fake-${n}`,
    });

    const cNum = deepClone(numObj);
    const cStr = deepClone(strObj);
    const cBool = deepClone(boolObj);
    const cSym = deepClone(symObj);
    const cBig = deepClone(bigObj);
    const cCustom = deepClone(custom);
    const cSub = deepClone(sub);
    const cFake = deepClone(fakeNum);

    cCustom.meta.count = 12345;

    return {
      bigSlot: BigInt.prototype.valueOf.call(cBig) === BigInt(n * 7),
      bigTag: Object.prototype.toString.call(cBig),
      boolSlot: Boolean.prototype.valueOf.call(cBool) === (n === 1),
      boolTag: Object.prototype.toString.call(cBool),
      customCycle: cCustom.self === cCustom,
      customIsolated: custom.meta.count === n,
      customNativeSlot: Number.prototype.valueOf.call(cCustom) === n,
      customOverriddenValueOf: cCustom.valueOf() === 9999,
      customSymbolKey: cCustom[TAG],
      distinctIdentities: cNum !== numObj && cStr !== strObj && cBool !== boolObj && cSym !== symObj && cBig !== bigObj,
      fakeLabel: cFake["label"],
      fakeProtoPreserved: Object.getPrototypeOf(cFake) === Number.prototype,
      numSlot: cNum.valueOf() === n * 10,
      numTag: Object.prototype.toString.call(cNum),
      strSlot: cStr.valueOf() === `v-${n}`,
      strTag: Object.prototype.toString.call(cStr),
      subInstance: cSub instanceof TaggedNumber,
      subSlot: Number.prototype.valueOf.call(cSub) === n + 5,
      subTag: cSub.tag,
      symSlot: Symbol.prototype.valueOf.call(cSym) === Symbol.prototype.valueOf.call(symObj),
      symTag: Object.prototype.toString.call(cSym),
    };
  },
  spec: ["evidence.clone.boxed-primitives"],
  want: (n) => ({
    bigSlot: true,
    bigTag: "[object BigInt]",
    boolSlot: true,
    boolTag: "[object Boolean]",
    customCycle: true,
    customIsolated: true,
    customNativeSlot: true,
    customOverriddenValueOf: true,
    customSymbolKey: "boxed-sym",
    distinctIdentities: true,
    fakeLabel: `fake-${n}`,
    fakeProtoPreserved: true,
    numSlot: true,
    numTag: "[object Number]",
    strSlot: true,
    strTag: "[object String]",
    subInstance: true,
    subSlot: true,
    subTag: "sub-tag",
    symSlot: true,
    symTag: "[object Symbol]",
  }),
});

property({
  cases: [new Number(1), new Number(2)],
  name: "supports boxed Number instances directly in property cases",
  run: (x) => ({ boxed: x instanceof Number, value: x.valueOf() }),
  spec: ["evidence.clone.boxed-cases"],
  want: (x) => ({ boxed: true, value: x.valueOf() }),
});

property({
  arb: arb.anything({ withBoxedValues: true }),
  name: "supports arb.anything({ withBoxedValues: true }) without breaking native boxed valueOf",
  run: (x) => {
    if (x instanceof Number) return { kind: "number", value: Object.is(x.valueOf(), -0) ? "-0" : String(x.valueOf()) };
    if (x instanceof String) return { kind: "string", value: x.valueOf() };
    if (x instanceof Boolean) return { kind: "boolean", value: String(x.valueOf()) };
    return { kind: "other", value: typeof x };
  },
  seed: 42,
  spec: ["evidence.clone.boxed-arb"],
  want: (x) => {
    if (x instanceof Number) return { kind: "number", value: Object.is(x.valueOf(), -0) ? "-0" : String(x.valueOf()) };
    if (x instanceof String) return { kind: "string", value: x.valueOf() };
    if (x instanceof Boolean) return { kind: "boolean", value: String(x.valueOf()) };
    return { kind: "other", value: typeof x };
  },
});

class FailingSyncCommand implements fc.Command<{ total: number }, { total: number }> {
  public constructor(private readonly delta: number) {}
  public check(): boolean {
    return true;
  }
  public run(m: { total: number }, r: { total: number }): void {
    m.total += this.delta;
    r.total += this.delta === 2 ? this.delta + 1 : this.delta;
  }
  public toString(): string {
    return `add(${this.delta})`;
  }
}

class FailingAsyncCommand implements fc.AsyncCommand<{ total: number }, { total: number }> {
  public constructor(private readonly delta: number) {}
  public check(): boolean {
    return true;
  }
  public async run(m: { total: number }, r: { total: number }): Promise<void> {
    await Promise.resolve();
    m.total += this.delta;
    r.total += this.delta === 2 ? this.delta + 1 : this.delta;
  }
  public toString(): string {
    return `asyncAdd(${this.delta})`;
  }
}

property({
  cases: [42, 1337],
  name: "prepareCase preserves sync CommandsIterable execution metadata for fast-check shrinking and counterexample reporting",
  run: (seed) => {
    const out = fc.check(
      fc.property(
        arb.commands([arb.integer({ max: 3, min: 1 }).map((n) => new FailingSyncCommand(n))]),
        (cmds) => {
          const { sample, check } = prepareCase(cmds, (expectedCmds) => {
            const m = { total: 0 };
            const r = { total: 0 };
            arb.modelRun(() => ({ model: m, real: r }), expectedCmds);
            return { diff: 0, total: m.total };
          }, "arb");
          const m = { total: 0 };
          const r = { total: 0 };
          arb.modelRun(() => ({ model: m, real: r }), sample);
          check({ diff: r.total - m.total, total: m.total });
        }
      ),
      { numRuns: 50, seed }
    );
    const rendered = out.counterexample?.[0]?.toString() ?? "";
    return {
      failed: out.failed,
      hasExecutedCommand: rendered.includes("add(2)"),
      shrunk: out.numShrinks > 0,
    };
  },
  spec: ["evidence.clone.commands-shrink-sync"],
  want: () => ({
    failed: true,
    hasExecutedCommand: true,
    shrunk: true,
  }),
});

scenario({
  boundary: cloneBoundary,
  cases: [42, 1337],
  name: "prepareCase preserves async CommandsIterable and Scheduler replay metadata while isolating sibling fields",
  run: async (_world, seed) => {
    const asyncCmdOut = await fc.check(
      fc.asyncProperty(
        arb.record({
          cmds: arb.commands([arb.integer({ max: 3, min: 1 }).map((n) => new FailingAsyncCommand(n))]),
          meta: arb.record({ touched: arb.constantFrom(false, true) }),
        }),
        async (input) => {
          const initialTouched = input.meta.touched;
          const { sample, check } = prepareCase(input, (expected) => {
            return { diff: 0, touched: expected.meta.touched };
          }, "arb");
          sample.meta.touched = !initialTouched;
          const m = { total: 0 };
          const r = { total: 0 };
          await arb.asyncModelRun(() => ({ model: m, real: r }), sample.cmds);
          if (input.meta.touched !== initialTouched) {
            throw new Error("input.meta was mutated");
          }
          check({ diff: r.total - m.total, touched: initialTouched });
        }
      ),
      { numRuns: 50, seed }
    );

    const schedOut = await fc.check(
      fc.asyncProperty(
        arb.record({
          s: arb.scheduler(),
          tag: arb.constantFrom("a", "b"),
        }),
        async (input) => {
          let wantInitialCount = -1;
          const { sample, check } = prepareCase(input, (expected) => {
            wantInitialCount = expected.s.count();
            return { count: 999, tag: expected.tag };
          }, "arb");
          const p = sample.s.schedule(Promise.resolve("done"));
          await sample.s.waitAll();
          await p;
          check({ count: wantInitialCount, tag: sample.tag });
        }
      ),
      { numRuns: 5, seed }
    );

    const asyncRendered = asyncCmdOut.counterexample?.[0]?.cmds.toString() ?? "";
    const schedReport = schedOut.counterexample?.[0]?.s.report() ?? [];
    return {
      asyncCmdFailed: asyncCmdOut.failed,
      asyncCmdHasExecuted: asyncRendered.includes("asyncAdd(2)"),
      asyncCmdShrunk: asyncCmdOut.numShrinks > 0,
      schedFailed: schedOut.failed,
      schedHasReplayReport: schedReport.length > 0,
    };
  },
  spec: ["evidence.clone.commands-scheduler-replay"],
  want: () => ({
    asyncCmdFailed: true,
    asyncCmdHasExecuted: true,
    asyncCmdShrunk: true,
    schedFailed: true,
    schedHasReplayReport: true,
  }),
});

property({
  cases: ["same-realm", "foreign-realm"],
  name: "deepClone preserves native brands for same-realm and node:vm built-in containers",
  run: (realm) => {
    const ctx = vm.createContext({});
    const dateVal = realm === "foreign-realm"
      ? (vm.runInContext("new Date(1700000000000)", ctx) as Date)
      : new Date(1700000000000);
    const mapVal = realm === "foreign-realm"
      ? (vm.runInContext('new Map([["k", { count: 1 }]])', ctx) as Map<string, { count: number }>)
      : new Map<string, { count: number }>([["k", { count: 1 }]]);
    const setVal = realm === "foreign-realm"
      ? (vm.runInContext("new Set([10, 20])", ctx) as Set<number>)
      : new Set<number>([10, 20]);
    const reVal = realm === "foreign-realm"
      ? (vm.runInContext("/abc/gi", ctx) as RegExp)
      : /abc/gi;
    const clonedDate = deepClone(dateVal);
    const clonedMap = deepClone(mapVal);
    const clonedSet = deepClone(setVal);
    const clonedRe = deepClone(reVal);
    clonedDate.setTime(0);
    clonedMap.set("k", { count: 99 });
    clonedSet.add(30);
    return {
      clonedDateMs: clonedDate.getTime(),
      clonedMapCount: clonedMap.get("k")?.count ?? -1,
      clonedReFlags: clonedRe.flags,
      clonedReSource: clonedRe.source,
      clonedSetHas30: clonedSet.has(30),
      origDateMs: dateVal.getTime(),
      origMapCount: mapVal.get("k")?.count ?? -1,
      origSetHas30: setVal.has(30),
    };
  },
  spec: ["evidence.clone.cross-realm"],
  want: () => ({
    clonedDateMs: 0,
    clonedMapCount: 99,
    clonedReFlags: "gi",
    clonedReSource: "abc",
    clonedSetHas30: true,
    origDateMs: 1700000000000,
    origMapCount: 1,
    origSetHas30: false,
  }),
});

property({
  cases: ["fixed", "resizable"],
  name: "deepClone preserves resizable ArrayBuffer capacity and length-tracking vs fixed views",
  run: (mode) => {
    const ArrayBufferCtor = ArrayBuffer as unknown as new (
      byteLength: number,
      options?: { readonly maxByteLength?: number }
    ) => ArrayBuffer & { readonly maxByteLength: number; readonly resizable: boolean; resize(n: number): void };
    const ab = mode === "resizable"
      ? new ArrayBufferCtor(4, { maxByteLength: 16 })
      : (new ArrayBuffer(4) as ArrayBuffer & { readonly maxByteLength: number; readonly resizable: boolean; resize(n: number): void });
    new Uint8Array(ab).set([1, 2, 3, 4]);
    const tracking = new Uint8Array(ab, 2);
    const fixed = new Uint8Array(ab, 2, 2);
    const dvTracking = new DataView(ab, 2);
    const dvFixed = new DataView(ab, 2, 2);
    const cloned = deepClone({ ab, dvFixed, dvTracking, fixed, tracking });
    const clonedAb = cloned.ab as ArrayBuffer & {
      readonly maxByteLength: number;
      readonly resizable: boolean;
      resize(n: number): void;
    };
    const beforeTracking = cloned.tracking.length;
    const beforeFixed = cloned.fixed.length;
    const beforeDvTracking = cloned.dvTracking.byteLength;
    const beforeDvFixed = cloned.dvFixed.byteLength;
    if (mode === "resizable") {
      clonedAb.resize(10);
    }
    return {
      afterDvFixed: cloned.dvFixed.byteLength,
      afterDvTracking: cloned.dvTracking.byteLength,
      afterFixed: cloned.fixed.length,
      afterTracking: cloned.tracking.length,
      beforeDvFixed,
      beforeDvTracking,
      beforeFixed,
      beforeTracking,
      isolatedFromOriginal: ab.byteLength === 4 && clonedAb !== ab,
      maxByteLength: clonedAb.maxByteLength,
      resizable: clonedAb.resizable,
      sharedBacking: cloned.tracking.buffer === clonedAb && cloned.fixed.buffer === clonedAb && cloned.dvTracking.buffer === clonedAb,
    };
  },
  spec: ["evidence.clone.resizable-buffer"],
  want: (mode) => ({
    afterDvFixed: 2,
    afterDvTracking: mode === "resizable" ? 8 : 2,
    afterFixed: 2,
    afterTracking: mode === "resizable" ? 8 : 2,
    beforeDvFixed: 2,
    beforeDvTracking: 2,
    beforeFixed: 2,
    beforeTracking: 2,
    isolatedFromOriginal: true,
    maxByteLength: mode === "resizable" ? 16 : 4,
    resizable: mode === "resizable",
    sharedBacking: true,
  }),
});

property({
  cases: [0, 2, 4],
  name: "deepClone clones out-of-bounds fixed, partially out-of-bounds, and length-tracking views on shrunk resizable ArrayBuffers",
  run: (shrunkSize) => {
    const ArrayBufferCtor = ArrayBuffer as unknown as new (
      byteLength: number,
      options?: { readonly maxByteLength?: number }
    ) => ArrayBuffer & { readonly maxByteLength: number; readonly resizable: boolean; resize(n: number): void };
    const ab = new ArrayBufferCtor(8, { maxByteLength: 16 });
    new Uint8Array(ab).set([10, 20, 30, 40, 50, 60, 70, 80]);

    const u8Fixed = new Uint8Array(ab, 6, 2);
    const u8Tracking = new Uint8Array(ab, 6);
    const u8Partial = new Uint8Array(ab, 2, 4);
    const dvFixed = new DataView(ab, 6, 2);
    const dvTracking = new DataView(ab, 6);
    const dvPartial = new DataView(ab, 2, 4);

    ab.resize(shrunkSize);
    Object.defineProperty(ab, "resize", {
      configurable: true,
      value: () => {
        throw new Error("shadowed resize should not be called");
      },
    });

    const cloned = deepClone({ ab, dvFixed, dvPartial, dvTracking, u8Fixed, u8Partial, u8Tracking });
    const clonedAb = cloned.ab as ArrayBuffer & {
      readonly maxByteLength: number;
      readonly resizable: boolean;
      resize(n: number): void;
    };

    const readDataViewBounds = (dv: DataView): { readonly byteLength: number; readonly byteOffset: number } | "oob" => {
      try {
        return { byteLength: dv.byteLength, byteOffset: dv.byteOffset };
      } catch (err) {
        return err instanceof TypeError ? "oob" : { byteLength: -1, byteOffset: -1 };
      }
    };

    const before = {
      abByteLength: clonedAb.byteLength,
      dvFixed: readDataViewBounds(cloned.dvFixed),
      dvPartial: readDataViewBounds(cloned.dvPartial),
      dvTracking: readDataViewBounds(cloned.dvTracking),
      preservedBytes: [...new Uint8Array(clonedAb)],
      sourceByteLength: ab.byteLength,
      u8Fixed: { byteOffset: cloned.u8Fixed.byteOffset, length: cloned.u8Fixed.length },
      u8Partial: { byteOffset: cloned.u8Partial.byteOffset, length: cloned.u8Partial.length },
      u8Tracking: { byteOffset: cloned.u8Tracking.byteOffset, length: cloned.u8Tracking.length },
    };

    const nativeResize = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resize")!.value as (
      this: ArrayBuffer,
      n: number
    ) => void;
    nativeResize.call(clonedAb, 12);

    const after = {
      abByteLength: clonedAb.byteLength,
      dvFixed: readDataViewBounds(cloned.dvFixed),
      dvPartial: readDataViewBounds(cloned.dvPartial),
      dvTracking: readDataViewBounds(cloned.dvTracking),
      preservedPrefix: [...new Uint8Array(clonedAb, 0, shrunkSize)],
      sourceByteLength: ab.byteLength,
      u8Fixed: { byteOffset: cloned.u8Fixed.byteOffset, length: cloned.u8Fixed.length },
      u8Partial: { byteOffset: cloned.u8Partial.byteOffset, length: cloned.u8Partial.length },
      u8Tracking: { byteOffset: cloned.u8Tracking.byteOffset, length: cloned.u8Tracking.length },
    };

    const sharedBacking =
      cloned.u8Fixed.buffer === clonedAb &&
      cloned.u8Tracking.buffer === clonedAb &&
      cloned.u8Partial.buffer === clonedAb &&
      cloned.dvFixed.buffer === clonedAb &&
      cloned.dvTracking.buffer === clonedAb &&
      cloned.dvPartial.buffer === clonedAb;

    return {
      after,
      before,
      isolatedFromOriginal: clonedAb !== ab && ab.byteLength === shrunkSize,
      maxByteLength: clonedAb.maxByteLength,
      resizable: clonedAb.resizable,
      sharedBacking,
    };
  },
  spec: ["evidence.clone.resizable-buffer-oob"],
  want: (shrunkSize) => ({
    after: {
      abByteLength: 12,
      dvFixed: { byteLength: 2, byteOffset: 6 },
      dvPartial: { byteLength: 4, byteOffset: 2 },
      dvTracking: { byteLength: 6, byteOffset: 6 },
      preservedPrefix: [10, 20, 30, 40].slice(0, shrunkSize),
      sourceByteLength: shrunkSize,
      u8Fixed: { byteOffset: 6, length: 2 },
      u8Partial: { byteOffset: 2, length: 4 },
      u8Tracking: { byteOffset: 6, length: 6 },
    },
    before: {
      abByteLength: shrunkSize,
      dvFixed: "oob",
      dvPartial: "oob",
      dvTracking: "oob",
      preservedBytes: [10, 20, 30, 40].slice(0, shrunkSize),
      sourceByteLength: shrunkSize,
      u8Fixed: { byteOffset: 0, length: 0 },
      u8Partial: { byteOffset: 0, length: 0 },
      u8Tracking: { byteOffset: 0, length: 0 },
    },
    isolatedFromOriginal: true,
    maxByteLength: 16,
    resizable: true,
    sharedBacking: true,
  }),
});

property({
  cases: ["shared-views", "large-max-capacity", "detached"],
  name: "deepClone shares shrunk resizable backing across view-only clones and still rejects detached resizable buffers",
  run: (mode) => {
    const ArrayBufferCtor = ArrayBuffer as unknown as new (
      byteLength: number,
      options?: { readonly maxByteLength?: number }
    ) => ArrayBuffer & {
      readonly maxByteLength: number;
      readonly resizable: boolean;
      resize(n: number): void;
      transfer(): ArrayBuffer;
    };
    const maxCapacity = mode === "large-max-capacity" ? 64 * 1024 * 1024 : 16;
    const ab = new ArrayBufferCtor(8, { maxByteLength: maxCapacity });
    new Uint8Array(ab).set([1, 2, 3, 4, 5, 6, 7, 8]);
    const u8Fixed = new Uint8Array(ab, 4, 3);
    const u8Tracking = new Uint8Array(ab, 4);
    const dvFixed = new DataView(ab, 4, 3);
    const dvTracking = new DataView(ab, 4);

    if (mode === "detached") {
      ab.transfer();
      try {
        deepClone(u8Fixed);
        return { errorMessage: "none", errorName: "none" };
      } catch (err) {
        return {
          errorMessage: err instanceof Error ? err.message : String(err),
          errorName: err instanceof Error ? err.name : typeof err,
        };
      }
    }

    ab.resize(2);
    const [cU8Fixed, cU8Tracking, cDvFixed, cDvTracking] = deepClone([u8Fixed, u8Tracking, dvFixed, dvTracking]);
    const sharedAb = cU8Fixed.buffer as ArrayBuffer & {
      readonly maxByteLength: number;
      resize(n: number): void;
    };
    const sharedBacking =
      cU8Tracking.buffer === sharedAb &&
      cDvFixed.buffer === sharedAb &&
      cDvTracking.buffer === sharedAb &&
      sharedAb !== ab;
    const beforeByteLength = sharedAb.byteLength;
    sharedAb.resize(10);
    return {
      afterDvFixed: { byteLength: cDvFixed.byteLength, byteOffset: cDvFixed.byteOffset },
      afterDvTracking: { byteLength: cDvTracking.byteLength, byteOffset: cDvTracking.byteOffset },
      afterU8Fixed: { byteOffset: cU8Fixed.byteOffset, length: cU8Fixed.length },
      afterU8Tracking: { byteOffset: cU8Tracking.byteOffset, length: cU8Tracking.length },
      beforeByteLength,
      maxByteLength: sharedAb.maxByteLength,
      sharedBacking,
      sourceByteLength: ab.byteLength,
    };
  },
  spec: ["evidence.clone.resizable-buffer-oob-shared"],
  want: (mode) =>
    mode === "detached"
      ? {
          errorMessage: "Cannot clone a detached ArrayBuffer",
          errorName: "TypeError",
        }
      : {
          afterDvFixed: { byteLength: 3, byteOffset: 4 },
          afterDvTracking: { byteLength: 6, byteOffset: 4 },
          afterU8Fixed: { byteOffset: 4, length: 3 },
          afterU8Tracking: { byteOffset: 4, length: 6 },
          beforeByteLength: 2,
          maxByteLength: mode === "large-max-capacity" ? 64 * 1024 * 1024 : 16,
          sharedBacking: true,
          sourceByteLength: 2,
        },
});

property({
  cases: ["fixed", "growable"],
  name: "deepClone preserves growable SharedArrayBuffer capacity and length-tracking vs fixed views",
  run: (mode) => {
    const SharedArrayBufferCtor = SharedArrayBuffer as unknown as new (
      byteLength: number,
      options?: { readonly maxByteLength?: number }
    ) => SharedArrayBuffer & { readonly growable: boolean; readonly maxByteLength: number; grow(n: number): void };
    const sab = mode === "growable"
      ? new SharedArrayBufferCtor(4, { maxByteLength: 16 })
      : (new SharedArrayBuffer(4) as SharedArrayBuffer & { readonly growable: boolean; readonly maxByteLength: number; grow(n: number): void });
    new Uint8Array(sab).set([5, 6, 7, 8]);
    const tracking = new Uint8Array(sab, 2);
    const fixed = new Uint8Array(sab, 2, 2);
    const dvTracking = new DataView(sab, 2);
    const dvFixed = new DataView(sab, 2, 2);
    const cloned = deepClone({ dvFixed, dvTracking, fixed, sab, tracking });
    const clonedSab = cloned.sab as SharedArrayBuffer & {
      readonly growable: boolean;
      readonly maxByteLength: number;
      grow(n: number): void;
    };
    if (mode === "growable") {
      clonedSab.grow(10);
    }
    return {
      afterDvFixed: cloned.dvFixed.byteLength,
      afterDvTracking: cloned.dvTracking.byteLength,
      afterFixed: cloned.fixed.length,
      afterTracking: cloned.tracking.length,
      growable: clonedSab.growable,
      isolatedFromOriginal: sab.byteLength === 4 && clonedSab !== sab,
      maxByteLength: clonedSab.maxByteLength,
      sharedBacking: cloned.tracking.buffer === clonedSab && cloned.fixed.buffer === clonedSab && cloned.dvTracking.buffer === clonedSab,
    };
  },
  spec: ["evidence.clone.growable-sab"],
  want: (mode) => ({
    afterDvFixed: 2,
    afterDvTracking: mode === "growable" ? 8 : 2,
    afterFixed: 2,
    afterTracking: mode === "growable" ? 8 : 2,
    growable: mode === "growable",
    isolatedFromOriginal: true,
    maxByteLength: mode === "growable" ? 16 : 4,
    sharedBacking: true,
  }),
});

const integrityArrays = [
  { kind: "readonly", value: Object.defineProperty([1, 2], "length", { writable: false }) },
  { kind: "nonextensible", value: Object.preventExtensions(Object.defineProperty([1, 2], "length", { writable: false })) },
  { kind: "sealed", value: Object.seal(Object.defineProperty([1, 2], "length", { writable: false })) },
  { kind: "frozen", value: Object.freeze([1, 2]) },
  { kind: "mutable", value: [1, 2] },
] as const;

property({
  cases: integrityArrays,
  name: "preserves the native array length descriptor independently of integrity level",
  run: ({ kind, value }) => {
    const result = {
      extensible: Object.isExtensible(value),
      sealed: Object.isSealed(value),
      frozen: Object.isFrozen(value),
      lengthWritable: Object.getOwnPropertyDescriptor(value, "length")?.writable,
    };
    const shrunk = Reflect.defineProperty(value, "length", { value: 1 });
    return { ...result, shrunk, length: value.length, originalLength: integrityArrays.find(f => f.kind === kind)?.value.length ?? -1 };
  },
  spec: ["evidence.clone.integrity"],
  want: ({ kind }) => ({
    extensible: kind === "readonly" || kind === "mutable",
    sealed: kind === "sealed" || kind === "frozen",
    frozen: kind === "frozen",
    lengthWritable: kind === "mutable",
    shrunk: kind === "mutable",
    length: kind === "mutable" ? 1 : 2,
    originalLength: 2,
  }),
});

const binaryIntegrityInput = (
  kind: "fixed" | "resizable" | "shared",
  integrity: "frozen" | "sealed" | "nonextensible" | "mutable" = "frozen",
  cycle = false
) => {
  const NativeArrayBuffer = ArrayBuffer as new (length: number, options?: { readonly maxByteLength?: number }) => ArrayBuffer;
  const buffer = kind === "shared" ? new SharedArrayBuffer(4) : kind === "resizable" ? new NativeArrayBuffer(4, { maxByteLength: 8 }) : new ArrayBuffer(4);
  const view = new DataView(buffer);
  view.setUint8(0, 7);
  if (cycle) {
    Object.defineProperty(buffer, "viewOwner", { value: view, writable: true, configurable: true });
    Object.defineProperty(view, "backingOwner", { value: buffer, writable: true, configurable: true });
  }
  for (const value of [buffer, view]) {
    if (integrity === "frozen") Object.freeze(value);
    else if (integrity === "sealed") Object.seal(value);
    else if (integrity === "nonextensible") Object.preventExtensions(value);
  }
  return { kind, integrity, cycle, buffer, view };
};
const binaryIntegrityInputs = [
  binaryIntegrityInput("fixed"),
  binaryIntegrityInput("resizable"),
  binaryIntegrityInput("shared"),
  binaryIntegrityInput("resizable", "sealed", true),
  binaryIntegrityInput("resizable", "nonextensible", true),
  binaryIntegrityInput("resizable", "mutable", true),
  binaryIntegrityInput("resizable", "frozen", true),
] as const;

property({
  cases: binaryIntegrityInputs,
  name: "preserves binary backing and view integrity and cycle aliases without freezing the underlying bytes",
  run: ({ kind, integrity, cycle, buffer, view }) => {
    const original = binaryIntegrityInputs.find(f => f.kind === kind && f.integrity === integrity && f.cycle === cycle);
    const result = {
      bufferFrozen: Object.isFrozen(buffer),
      viewFrozen: Object.isFrozen(view),
      bufferSealed: Object.isSealed(buffer),
      viewSealed: Object.isSealed(view),
      bufferNewProperty: Reflect.defineProperty(buffer, "extra", { value: 3 }),
      viewNewProperty: Reflect.defineProperty(view, "extra", { value: 3 }),
      alias: view.buffer === buffer,
      cycleAlias: Object.getOwnPropertyDescriptor(buffer, "viewOwner")?.value === view && Object.getOwnPropertyDescriptor(view, "backingOwner")?.value === buffer,
    };
    view.setUint8(0, 11);
    return { ...result, clonedByte: new Uint8Array(buffer)[0] ?? -1, originalByte: original?.view.getUint8(0) ?? -1 };
  },
  spec: ["evidence.clone.integrity"],
  want: ({ integrity, cycle }) => ({
    bufferFrozen: integrity === "frozen",
    viewFrozen: integrity === "frozen",
    bufferSealed: integrity === "frozen" || integrity === "sealed",
    viewSealed: integrity === "frozen" || integrity === "sealed",
    bufferNewProperty: integrity === "mutable",
    viewNewProperty: integrity === "mutable",
    alias: true,
    cycleAlias: cycle,
    clonedByte: 11,
    originalByte: 7,
  }),
});

const integrityRegexps = [
  { kind: "readonly", value: Object.defineProperty(/x/g, "lastIndex", { value: 2, writable: false }) },
  { kind: "nonextensible", value: Object.preventExtensions(Object.defineProperties(/x/g, { lastIndex: { value: 2, writable: false }, extra: { value: 1, configurable: true } })) },
  { kind: "mutable", value: Object.assign(/x/g, { lastIndex: 2 }) },
] as const;

property({
  cases: integrityRegexps,
  name: "preserves the RegExp lastIndex descriptor through the same native descriptor owner",
  run: ({ kind, value }) => {
    const writable = Object.getOwnPropertyDescriptor(value, "lastIndex")?.writable;
    const changed = Reflect.defineProperty(value, "lastIndex", { value: 3 });
    return { writable, changed, lastIndex: value.lastIndex, originalLastIndex: integrityRegexps.find(f => f.kind === kind)?.value.lastIndex ?? -1 };
  },
  spec: ["evidence.clone.integrity"],
  want: ({ kind }) => ({ writable: kind === "mutable", changed: kind === "mutable", lastIndex: kind === "mutable" ? 3 : 2, originalLastIndex: 2 }),
});

const nonextensibleTypedInputs = [
  { kind: "fixed", value: Object.preventExtensions(Uint8Array.of(7, 9)) },
  { kind: "empty", value: Object.preventExtensions(new Uint8Array(0)) },
  { kind: "buffer", value: Object.preventExtensions(Buffer.from([7, 9])) },
  { kind: "shared", value: Object.preventExtensions(new Uint8Array(new SharedArrayBuffer(2))) },
] as const;

property({
  cases: nonextensibleTypedInputs,
  name: "preserves native nonextensible populated and empty typed views without resealing",
  run: ({ kind, value }) => {
    const result = {
      extensible: Object.isExtensible(value),
      sealed: Object.isSealed(value),
      frozen: Object.isFrozen(value),
      extra: Reflect.defineProperty(value, "extra", { value: 1 }),
      nativeBuffer: Buffer.isBuffer(value),
    };
    if (value.length > 0) value[0] = 11;
    return {
      ...result,
      byte: value[0] ?? -1,
      originalByte: nonextensibleTypedInputs.find(f => f.kind === kind)?.value[0] ?? -1,
    };
  },
  spec: ["evidence.clone.integrity"],
  want: ({ kind }) => ({
    extensible: false,
    sealed: true,
    frozen: kind === "empty",
    extra: false,
    nativeBuffer: kind === "buffer",
    byte: kind === "empty" ? -1 : 11,
    originalByte: kind === "empty" ? -1 : kind === "shared" ? 0 : 7,
  }),
});

// 19. customInspect isolation and nonce-tagged scheduler sentinel in stableKey
property({
  cases: [707, 808],
  name: "never invokes user [inspect.custom] when a nested scheduler is present and avoids accidental Symbol collisions",
  run: (seed) => {
    const [s1, s2] = fc.sample(arb.scheduler(), { numRuns: 2, seed });
    if (!s1 || !s2) throw new Error("expected 2 scheduler samples");

    let throwingInspectCalls = 0;
    const bad = {
      value: 1,
      [inspect.custom]() {
        throwingInspectCalls += 1;
        throw new Error("custom inspect must not be invoked");
      },
    };

    let collidingInspectCalls = 0;
    const c1 = {
      field: "alpha",
      [inspect.custom]() {
        collidingInspectCalls += 1;
        return "CONSTANT";
      },
    };
    const c2 = {
      field: "beta",
      [inspect.custom]() {
        collidingInspectCalls += 1;
        return "CONSTANT";
      },
    };

    const badKey1 = stableKey({ bad, s: s1 });
    const badKey2 = stableKey({ bad, s: s1 });
    const badKeyOther = stableKey({ bad, s: s2 });
    const cKey1 = stableKey({ c: c1, s: s1 });
    const cKey2 = stableKey({ c: c2, s: s1 });

    // Ordinary Symbol("Scheduler#...") must not accidentally collide with a real scheduler
    const topKey = stableKey(s1);
    const ordinarySymbolKey = stableKey({ s: Symbol(topKey) });
    const realKey = stableKey({ s: s1 });

    return {
      badDistinctByScheduler: badKey1 !== badKeyOther,
      badIdempotent: badKey1 === badKey2 && badKey1.length > 0,
      collidingDistinct: cKey1 !== cKey2,
      collidingInspectNotCalled: collidingInspectCalls === 0,
      ordinarySymbolDistinct: ordinarySymbolKey !== realKey,
      throwingInspectNotCalled: throwingInspectCalls === 0,
    };
  },
  spec: ["evidence.clone.stablekey-custom-inspect"],
  want: () => ({
    badDistinctByScheduler: true,
    badIdempotent: true,
    collidingDistinct: true,
    collidingInspectNotCalled: true,
    ordinarySymbolDistinct: true,
    throwingInspectNotCalled: true,
  }),
});

// 20. Binary containers (ArrayBuffer, SharedArrayBuffer, DataView, TypedArray) with nested schedulers
property({
  cases: [909, 1010],
  name: "preserves bytes, view bounds, prototypes, and buffer schedulers across binary containers in stableKey",
  run: (seed) => {
    const [s1, s2] = fc.sample(arb.scheduler(), { numRuns: 2, seed });
    if (!s1 || !s2) throw new Error("expected 2 scheduler samples");

    // ArrayBuffer with attached scheduler
    const ab1 = new ArrayBuffer(4);
    new Uint8Array(ab1).set([1, 2, 3, 4]);
    const ab2 = new ArrayBuffer(4);
    new Uint8Array(ab2).set([1, 2, 3, 5]);
    Object.assign(ab1, { s: s1 });
    Object.assign(ab2, { s: s1 });

    // SharedArrayBuffer with attached scheduler
    const sab1 = new SharedArrayBuffer(4);
    new Uint8Array(sab1).set([10, 20, 30, 40]);
    const sab2 = new SharedArrayBuffer(4);
    new Uint8Array(sab2).set([10, 20, 30, 41]);
    Object.assign(sab1, { s: s1 });
    Object.assign(sab2, { s: s1 });

    // DataView with attached scheduler and distinct offsets/bytes
    const dvBuf1 = new ArrayBuffer(6);
    new Uint8Array(dvBuf1).set([0, 1, 2, 3, 4, 5]);
    const dvBuf2 = new ArrayBuffer(6);
    new Uint8Array(dvBuf2).set([0, 1, 2, 9, 4, 5]);
    const dv1 = Object.assign(new DataView(dvBuf1, 1, 3), { s: s1 });
    const dv2 = Object.assign(new DataView(dvBuf2, 1, 3), { s: s1 });
    const dvOffset = Object.assign(new DataView(dvBuf1, 2, 3), { s: s1 });

    // TypedArray (Uint8Array) with attached scheduler vs plain object with Uint8Array.prototype
    const taBuf1 = new ArrayBuffer(6);
    new Uint8Array(taBuf1).set([9, 1, 2, 3, 8, 7]);
    const taBuf2 = new ArrayBuffer(6);
    new Uint8Array(taBuf2).set([9, 1, 2, 4, 8, 7]);
    const ta1 = Object.assign(new Uint8Array(taBuf1, 1, 3), { s: s1 });
    const ta2 = Object.assign(new Uint8Array(taBuf2, 1, 3), { s: s1 });
    const fakeTa = Object.assign(Object.create(Uint8Array.prototype) as Record<PropertyKey, unknown>, {
      0: 1,
      1: 2,
      2: 3,
      s: s1,
    });

    // Scheduler attached to a view's backing .buffer (not on the view itself)
    const backedA = new ArrayBuffer(4);
    new Uint8Array(backedA).set([5, 6, 7, 8]);
    Object.assign(backedA, { s: s1 });
    const backedB = new ArrayBuffer(4);
    new Uint8Array(backedB).set([5, 6, 7, 8]);
    Object.assign(backedB, { s: s2 });
    const dvBackedA = new DataView(backedA, 0, 4);
    const dvBackedB = new DataView(backedB, 0, 4);
    const taBackedA = new Uint8Array(backedA, 0, 4);
    const taBackedB = new Uint8Array(backedB, 0, 4);

    // Ensure own getters on binary containers are not invoked and inputs are not mutated
    let getterCalled = false;
    Object.defineProperty(ta1, "boom", {
      enumerable: true,
      get() {
        getterCalled = true;
        throw new Error("getter must not be called");
      },
    });
    const ta1Key = stableKey(ta1);

    return {
      abDistinct: stableKey(ab1) !== stableKey(ab2),
      abBytesIntact: new Uint8Array(ab1)[3] === 4 && new Uint8Array(ab2)[3] === 5,
      dvBackedDistinct: stableKey(dvBackedA) !== stableKey(dvBackedB),
      dvDistinctByBytes: stableKey(dv1) !== stableKey(dv2),
      dvDistinctByOffset: stableKey(dv1) !== stableKey(dvOffset),
      getterNotCalled: !getterCalled,
      sabDistinct: stableKey(sab1) !== stableKey(sab2),
      taBackedPairDistinct: stableKey({ b: backedA, v: taBackedA }) !== stableKey({ b: backedB, v: taBackedB }),
      taDistinctByBytes: ta1Key !== stableKey(ta2),
      taDistinctFromFakeProto: ta1Key !== stableKey(fakeTa),
    };
  },
  spec: ["evidence.clone.stablekey-binary-containers"],
  want: () => ({
    abDistinct: true,
    abBytesIntact: true,
    dvBackedDistinct: true,
    dvDistinctByBytes: true,
    dvDistinctByOffset: true,
    getterNotCalled: true,
    sabDistinct: true,
    taBackedPairDistinct: true,
    taDistinctByBytes: true,
    taDistinctFromFakeProto: true,
  }),
});

// 21. Detached ArrayBuffer and views over detached ArrayBuffer with nested schedulers
property({
  cases: [1111, 1212],
  name: "handles detached ArrayBuffers and views over detached ArrayBuffers safely in stableKey",
  run: (seed) => {
    const [s1, s2] = fc.sample(arb.scheduler(), { numRuns: 2, seed });
    if (!s1 || !s2) throw new Error("expected 2 scheduler samples");

    // Detached ArrayBuffer with scheduler attached directly
    const ab1 = new ArrayBuffer(4);
    const ab2 = new ArrayBuffer(4);
    Object.assign(ab1, { s: s1 });
    Object.assign(ab2, { s: s2 });
    structuredClone(ab1, { transfer: [ab1] });
    structuredClone(ab2, { transfer: [ab2] });

    // Views over a detached ArrayBuffer where the scheduler is on the view
    const rawViewBuf = new ArrayBuffer(4);
    const detachedU8 = Object.assign(new Uint8Array(rawViewBuf), { s: s1 });
    const detachedDv = Object.assign(new DataView(rawViewBuf), { s: s1 });
    structuredClone(rawViewBuf, { transfer: [rawViewBuf] });

    // Views over a detached ArrayBuffer where the scheduler is on the detached backing buffer
    const backedDetached1 = new ArrayBuffer(4);
    const backedDetached2 = new ArrayBuffer(4);
    Object.assign(backedDetached1, { s: s1 });
    Object.assign(backedDetached2, { s: s2 });
    const dvOnDetached1 = new DataView(backedDetached1);
    const dvOnDetached2 = new DataView(backedDetached2);
    const u8OnDetached1 = new Uint8Array(backedDetached1);
    structuredClone(backedDetached1, { transfer: [backedDetached1] });
    structuredClone(backedDetached2, { transfer: [backedDetached2] });

    const abKey1 = stableKey(ab1);
    const abKey1Repeat = stableKey(ab1);
    const abKey2 = stableKey(ab2);
    const u8Key = stableKey(detachedU8);
    const dvKey = stableKey(detachedDv);
    const dvBackedKey1 = stableKey(dvOnDetached1);
    const dvBackedKey2 = stableKey(dvOnDetached2);
    const u8BackedKey = stableKey(u8OnDetached1);

    return {
      abDistinct: abKey1 !== abKey2,
      abIdempotent: abKey1 === abKey1Repeat && abKey1.includes("detached"),
      dvBackedDistinct: dvBackedKey1 !== dvBackedKey2,
      dvKeyHasDetached: dvKey.includes("detached") && dvKey.includes("Scheduler#"),
      u8BackedNonEmpty: u8BackedKey.length > 0,
      u8KeyHasScheduler: u8Key.includes("Scheduler#"),
    };
  },
  spec: ["evidence.clone.stablekey-detached-buffers"],
  want: () => ({
    abDistinct: true,
    abIdempotent: true,
    dvBackedDistinct: true,
    dvKeyHasDetached: true,
    u8BackedNonEmpty: true,
    u8KeyHasScheduler: true,
  }),
});

// 22. Shrunk resizable ArrayBuffer views (fixed & length-tracking Uint8Array and DataView) with nested schedulers
property({
  cases: [1313, 1414],
  name: "handles shrunk out-of-bounds resizable ArrayBuffer views with nested schedulers in stableKey and deepClone",
  run: (seed) => {
    const [s1, s2] = fc.sample(arb.scheduler(), { numRuns: 2, seed });
    if (!s1 || !s2) throw new Error("expected 2 scheduler samples");

    const ResizableArrayBufferCtor = ArrayBuffer as unknown as new (
      byteLength: number,
      options?: { readonly maxByteLength?: number }
    ) => ArrayBuffer & { readonly maxByteLength: number; readonly resizable: boolean; resize(n: number): void };

    const makeBuffer = () => {
      const b = new ResizableArrayBufferCtor(32, { maxByteLength: 64 });
      new Uint8Array(b).set([42, 7, 9]);
      return b;
    };

    // Non-power-of-two offset (20) across fixed and length-tracking Uint8Array and DataView
    const b1 = makeBuffer();
    const u8Fixed1 = Object.assign(new Uint8Array(b1, 20, 8), { scheduler: s1 });
    const u8Tracking1 = Object.assign(new Uint8Array(b1, 20), { scheduler: s1 });
    const dvFixed1 = Object.assign(new DataView(b1, 20, 8), { scheduler: s1 });
    const dvTracking1 = Object.assign(new DataView(b1, 20), { scheduler: s1 });
    b1.resize(1);

    let shadowedResizeCalls = 0;
    Object.defineProperty(b1, "resize", {
      configurable: true,
      value: () => {
        shadowedResizeCalls += 1;
        throw new Error("shadowed resize must not be called");
      },
    });

    const b2 = makeBuffer();
    const u8Fixed2 = Object.assign(new Uint8Array(b2, 20, 8), { scheduler: s2 });
    const u8Tracking2 = Object.assign(new Uint8Array(b2, 20), { scheduler: s2 });
    const dvFixed2 = Object.assign(new DataView(b2, 20, 8), { scheduler: s2 });
    const dvTracking2 = Object.assign(new DataView(b2, 20), { scheduler: s2 });
    b2.resize(1);

    // Scheduler attached to the shrunk backing buffer itself
    const backedBuf1 = makeBuffer();
    Object.assign(backedBuf1, { scheduler: s1 });
    const backedU8Fixed1 = new Uint8Array(backedBuf1, 20, 8);
    const backedDvTracking1 = new DataView(backedBuf1, 20);
    backedBuf1.resize(1);

    const backedBuf2 = makeBuffer();
    Object.assign(backedBuf2, { scheduler: s2 });
    const backedU8Fixed2 = new Uint8Array(backedBuf2, 20, 8);
    const backedDvTracking2 = new DataView(backedBuf2, 20);
    backedBuf2.resize(1);

    const u8FixedKey1 = stableKey({ v: u8Fixed1 });
    const u8FixedKey1Repeat = stableKey({ v: u8Fixed1 });
    const u8FixedKey2 = stableKey({ v: u8Fixed2 });
    const u8TrackingKey1 = stableKey({ v: u8Tracking1 });
    const u8TrackingKey2 = stableKey({ v: u8Tracking2 });
    const dvFixedKey1 = stableKey({ v: dvFixed1 });
    const dvFixedKey2 = stableKey({ v: dvFixed2 });
    const dvTrackingKey1 = stableKey({ v: dvTracking1 });
    const dvTrackingKey2 = stableKey({ v: dvTracking2 });
    const backedU8Key1 = stableKey({ v: backedU8Fixed1 });
    const backedU8PairKey1 = stableKey({ b: backedBuf1, v: backedU8Fixed1 });
    const backedU8PairKey2 = stableKey({ b: backedBuf2, v: backedU8Fixed2 });
    const backedDvKey1 = stableKey({ v: backedDvTracking1 });
    const backedDvKey2 = stableKey({ v: backedDvTracking2 });

    // Also verify deepClone shares the same canonical helper for non-power-of-two OOB views
    const cloneBuf = makeBuffer();
    const cU8Fixed = new Uint8Array(cloneBuf, 20, 8);
    const cU8Tracking = new Uint8Array(cloneBuf, 20);
    const cDvFixed = new DataView(cloneBuf, 20, 8);
    const cDvTracking = new DataView(cloneBuf, 20);
    cloneBuf.resize(1);
    const cloned = deepClone({ b: cloneBuf, dvFixed: cDvFixed, dvTracking: cDvTracking, u8Fixed: cU8Fixed, u8Tracking: cU8Tracking });
    const clonedBeforeLen = cloned.b.byteLength;
    (cloned.b as ArrayBuffer & { resize(n: number): void }).resize(36);

    return {
      backedDvDistinct: backedDvKey1 !== backedDvKey2 && backedDvKey1.includes("Scheduler#"),
      backedU8NonEmpty: backedU8Key1.length > 0,
      backedU8PairDistinct: backedU8PairKey1 !== backedU8PairKey2 && backedU8PairKey1.includes("Scheduler#"),
      cloneAfterBounds: {
        dvFixed: [cloned.dvFixed.byteOffset, cloned.dvFixed.byteLength],
        dvTracking: [cloned.dvTracking.byteOffset, cloned.dvTracking.byteLength],
        u8Fixed: [cloned.u8Fixed.byteOffset, cloned.u8Fixed.length],
        u8Tracking: [cloned.u8Tracking.byteOffset, cloned.u8Tracking.length],
      },
      cloneBeforeLen: clonedBeforeLen,
      dvFixedDistinct: dvFixedKey1 !== dvFixedKey2 && dvFixedKey1.includes("Scheduler#"),
      dvTrackingDistinct: dvTrackingKey1 !== dvTrackingKey2 && dvTrackingKey1.includes("Scheduler#"),
      shadowedResizeNotCalled: shadowedResizeCalls === 0,
      sourceBuffersUnmodified:
        b1.byteLength === 1 &&
        b2.byteLength === 1 &&
        backedBuf1.byteLength === 1 &&
        cloneBuf.byteLength === 1 &&
        new Uint8Array(b1)[0] === 42,
      u8FixedDistinct: u8FixedKey1 !== u8FixedKey2 && u8FixedKey1.includes("Scheduler#"),
      u8FixedIdempotent: u8FixedKey1 === u8FixedKey1Repeat,
      u8TrackingDistinct: u8TrackingKey1 !== u8TrackingKey2 && u8TrackingKey1.includes("Scheduler#"),
    };
  },
  spec: ["evidence.clone.stablekey-shrunk-resizable-views"],
  want: () => ({
    backedDvDistinct: true,
    backedU8NonEmpty: true,
    backedU8PairDistinct: true,
    cloneAfterBounds: {
      dvFixed: [20, 8],
      dvTracking: [20, 16],
      u8Fixed: [20, 8],
      u8Tracking: [20, 16],
    },
    cloneBeforeLen: 1,
    dvFixedDistinct: true,
    dvTrackingDistinct: true,
    shadowedResizeNotCalled: true,
    sourceBuffersUnmodified: true,
    u8FixedDistinct: true,
    u8FixedIdempotent: true,
    u8TrackingDistinct: true,
  }),
});

const generatedKeyOrder = arb.uniqueArray(arb.integer({ min: 1, max: 5 }), {
  minLength: 5,
  maxLength: 5,
});
const generatedOrderedRecord = generatedKeyOrder.map((order) =>
  Object.fromEntries(order.map((key) => [`k${key}`, key]))
);

property({
  arb: generatedOrderedRecord,
  name: "counts generated record insertion orders as distinct inputs",
  run: (record) => ({ keys: Object.keys(record) }),
  seed: 12345,
  spec: ["evidence.clone.generated-record-order"],
  want: (record) => ({ keys: Object.getOwnPropertyNames(record) }),
});

property({
  arb: generatedKeyOrder.map((order) => new Map(order.map((key) => [key, key]))),
  name: "counts generated Map insertion orders as distinct inputs",
  run: (map) => ({ keys: [...map.keys()] }),
  seed: 12345,
  spec: ["evidence.clone.generated-map-order"],
  want: (map) => ({ keys: Array.from(map.entries(), ([key]) => key) }),
});

property({
  arb: generatedKeyOrder.map((order) => new Set(order)),
  name: "counts generated Set insertion orders as distinct inputs",
  run: (set) => ({ keys: [...set] }),
  seed: 12345,
  spec: ["evidence.clone.generated-set-order"],
  want: (set) => ({ keys: Array.from(set.keys()) }),
});

scenario({
  arb: generatedOrderedRecord,
  boundary: cloneBoundary,
  name: "counts generated record insertion orders in a scenario",
  run: (_world, record) => ({ keys: Object.keys(record) }),
  seed: 12345,
  spec: ["evidence.clone.scenario-generated-record-order"],
  want: (record) => ({ keys: Object.getOwnPropertyNames(record) }),
});

property({
  cases: [false, true],
  name: "distinguishes observable input order but not repeated or canonical orders",
  run: (reverse) => {
    const order = reverse ? [2, 1] : [1, 2];
    const opposite = [...order].reverse();
    const records = [order, opposite].map((keys) =>
      Object.fromEntries(keys.map((key) => [`k${key}`, key]))
    );
    const maps = [order, opposite].map((keys) =>
      new Map(keys.map((key) => [key, key]))
    );
    const sets = [order, opposite].map((keys) => new Set(keys));
    const numericRecords = [order, opposite].map((keys) =>
      Object.fromEntries(keys.map((key) => [key, key]))
    );
    return {
      canonicalNumericOrder: new Set(numericRecords.map(stableKey)).size,
      mapOrder: new Set(maps.map(stableKey)).size,
      recordOrder: new Set(records.map(stableKey)).size,
      repeatedMaps: maps.every((map) => stableKey(map) === stableKey(deepClone(map))),
      repeatedRecords: records.every((record) => stableKey(record) === stableKey(deepClone(record))),
      repeatedSets: sets.every((set) => stableKey(set) === stableKey(deepClone(set))),
      setOrder: new Set(sets.map(stableKey)).size,
    };
  },
  spec: ["evidence.clone.stablekey-order"],
  want: () => ({
    canonicalNumericOrder: 1,
    mapOrder: 2,
    recordOrder: 2,
    repeatedMaps: true,
    repeatedRecords: true,
    repeatedSets: true,
    setOrder: 2,
  }),
});
