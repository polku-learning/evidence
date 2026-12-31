import * as fc from "fast-check";
import { arb, createDialect, property } from "../src/index.js";
import type { Immutable } from "../src/types.js";

type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : never;

type Ok<T> = { readonly ok: true; readonly value: T };
type Err<E> = { readonly ok: false; readonly error: E };
type Result<T, E> = Ok<T> | Err<E>;

const parsePositive = (n: number): Result<number, "non-positive"> =>
  n > 0 ? { ok: true, value: n } : { error: "non-positive", ok: false };

const doubleChecked = (n: number): Result<number, "too-large"> =>
  n <= 100 ? { ok: true, value: n * 2 } : { error: "too-large", ok: false };

const explodeOnNegative = (n: number): number => {
  if (n < 0) throw new RangeError("negative");
  return n * 3;
};

property({
  arb: arb.integer({ max: 1000, min: -1000 }),
  name: "addition is commutative with arb",
  run: (n) => ({ left: n + 7, right: 7 + n }),
  spec: ["evidence.prop.arb"],
  want: (n) => ({ left: n + 7, right: n + 7 }),
});

property({
  arb: arb.integer({ max: 50, min: 1 }),
  name: "medium finite arb passes all default runs after reaching minDistinct",
  run: (n) => ({ doubled: n * 2, inRange: n >= 1 && n <= 50 }),
  spec: ["evidence.prop.arb.medium-domain"],
  want: (n) => ({ doubled: n + n, inRange: true }),
});

property({
  arb: arb.integer({ max: 1000, min: -1000 }),
  name: "accepts seed on arb property",
  run: (n) => ({ doubled: n * 2 }),
  seed: 42,
  spec: ["evidence.prop.arb.seed"],
  want: (n) => ({ doubled: n + n }),
});

property({
  cases: [1, 5, 42],
  name: "result chaining returns early failure object cleanly",
  run: (n) => {
    const first = parsePositive(n);
    if (!first.ok) return { first, step: "first" };
    const second = doubleChecked(first.value);
    if (!second.ok) return { second, step: "second" };
    return { step: "done", value: second.value };
  },
  spec: ["evidence.prop.result-chain"],
  want: (n) => ({ step: "done", value: n * 2 }),
});

property({
  cases: [-5, -1, 0, 4],
  name: "captures thrown exceptions as tagged evidence",
  run: (n) => {
    try {
      return { outcome: "returned", value: explodeOnNegative(n) };
    } catch (err) {
      return {
        name: err instanceof Error ? err.name : "unknown",
        outcome: "threw",
      };
    }
  },
  spec: ["evidence.prop.throw"],
  want: (n) =>
    n < 0
      ? { name: "RangeError", outcome: "threw" }
      : { outcome: "returned", value: n * 3 },
});

property({
  cases: [
    ["a", "b"],
    ["x", "y"],
  ],
  name: "compares mutable mapped arrays against readonly literal arrays",
  run: (items) => ({
    mapped: items.map((s) => [s, s.toUpperCase()]),
  }),
  spec: ["evidence.prop.arrays"],
  want: (items) => ({
    mapped:
      items[0] === "a"
        ? [
            ["a", "A"],
            ["b", "B"],
          ]
        : [
            ["x", "X"],
            ["y", "Y"],
          ],
  }),
});

type CustomSpec = "custom.spec.1" | "custom.spec.2";
const custom = createDialect<CustomSpec>();

custom.property({
  cases: ["alpha", "beta", "gamma"],
  name: "enforces custom SpecId union",
  run: (word) => ({ length: word.length, upper: word.toUpperCase() }),
  spec: ["custom.spec.1"],
  want: (word) => ({
    length: word.length,
    upper: word === "alpha" ? "ALPHA" : word === "beta" ? "BETA" : "GAMMA",
  }),
});

declare const BRAND: unique symbol;
type BrandedCents = number & { readonly [BRAND]: "cents" };
const cents = (n: number): BrandedCents => n as BrandedCents;

property({
  cases: [100, 250],
  name: "preserves branded primitives without mapping their prototype methods",
  run: (n) => ({ amount: cents(n) }),
  spec: ["evidence.prop.branded"],
  want: (n) => ({ amount: cents(n) }),
});

property({
  cases: [{ row: { n: 1 } }, { row: { n: 3 } }],
  name: "want sees the original nested input after run changes its copy",
  run: (input) => ++input.row.n,
  spec: ["evidence.prop.cases"],
  want: (input) => input.row.n + 1,
});

const roleCases = [{ role: "admin" }, { role: "user" }] as const;
type RoleCase = { readonly role: "admin" } | { readonly role: "user" };

property({
  cases: roleCases,
  name: "accepts as const case table and infers readonly literal union",
  run: (x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return { role: x.role };
  },
  spec: ["evidence.prop.const-cases"],
  want: (x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return { role: x.role };
  },
});

custom.property({
  cases: roleCases,
  name: "accepts as const case table in createDialect().property",
  run: (x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return { role: x.role };
  },
  spec: ["custom.spec.2"],
  want: (x) => ({ role: x.role }),
});

property({
  cases: [1, "a"],
  name: "accepts inline mixed literal tuple cases",
  run: (x) => {
    const _check: AssertEqual<typeof x, string | number> = true;
    void _check;
    return { tag: typeof x, text: String(x) };
  },
  spec: ["evidence.prop.mixed-cases"],
  want: (x) => ({
    tag: typeof x === "number" ? "number" : "string",
    text: String(x),
  }),
});

custom.property({
  cases: [1, "a"],
  name: "accepts inline mixed literal tuple cases in createDialect().property",
  run: (x) => {
    const _check: AssertEqual<typeof x, string | number> = true;
    void _check;
    return { text: String(x) };
  },
  spec: ["custom.spec.2"],
  want: (x) => ({ text: String(x) }),
});

property({
  cases: [{ kind: "a", a: 1 }, { kind: "b", b: "x" }],
  name: "accepts inline disjoint object cases",
  run: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
  spec: ["evidence.prop.disjoint-cases"],
  want: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
});

custom.property({
  cases: [{ kind: "a", a: 1 }, { kind: "b", b: "x" }],
  name: "accepts inline disjoint object cases in createDialect().property",
  run: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
  spec: ["custom.spec.2"],
  want: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
});

const mixedConstantArb = arb.constantFrom("a", 1);
const _mixedConstantArbCheck: AssertEqual<typeof mixedConstantArb, fc.Arbitrary<"a" | 1>> = true;
void _mixedConstantArbCheck;

property({
  cases: [42, 99],
  name: "samples heterogeneous values from arb.constantFrom",
  run: (seed) => {
    const samples = fc.sample(mixedConstantArb, { numRuns: 20, seed });
    return {
      allValid: samples.every((v) => v === "a" || v === 1),
      hasNumber: samples.includes(1),
      hasString: samples.includes("a"),
    };
  },
  spec: ["evidence.prop.constant-from"],
  want: () => ({
    allValid: true,
    hasNumber: true,
    hasString: true,
  }),
});

property({
  arb: arb.set(arb.integer()),
  name: "arb.set yields Set instances with clone isolation between run and want",
  run: (values: Set<number>) => {
    const isSet = values instanceof Set;
    const before = values.size;
    values.clear();
    return {
      afterClear: values.size,
      before,
      isSet,
    };
  },
  spec: ["evidence.prop.arb.set"],
  want: (values: Set<number>) => ({
    afterClear: 0,
    before: values.size,
    isSet: true,
  }),
});

property({
  arb: arb.uniqueArray(arb.integer()),
  name: "arb.uniqueArray still yields Array instances",
  run: (values: number[]) => ({
    isArray: Array.isArray(values),
    length: values.length,
    uniqueCount: new Set(values).size,
  }),
  spec: ["evidence.prop.arb.unique-array"],
  want: (values: number[]) => ({
    isArray: true,
    length: values.length,
    uniqueCount: values.length,
  }),
});

property({
  cases: [1, 2],
  name: "accepts objects with a non-callable then string property",
  run: (n) => ({ then: `step-${n}`, value: n }),
  spec: ["evidence.prop.non-callable-then"],
  want: (n) => ({ then: `step-${n}`, value: n }),
});

const META = Symbol("meta");

property({
  cases: [1, 2],
  name: "accepts objects that pair a string key with a symbol key",
  run: (n) => ({ [META]: n, value: n }),
  spec: ["evidence.prop.string-and-symbol"],
  want: (n) => ({ [META]: n, value: n }),
});

const leadingTuple = (n: number): readonly [number, ...number[]] => [n, n + 1];
const trailingTuple = (n: number): [...number[], number] => [n, n + 2];
const wrappedItems = (n: number): { readonly items: number[] } => ({ items: n > 0 ? [n] : [] });

property({
  cases: [1, 2],
  name: "accepts fixed non-empty tuples as evidence",
  run: (n): [number, number] => [n, n * 2],
  spec: ["evidence.prop.tuples.fixed"],
  want: (n): readonly [number, number] => [n, n * 2],
});

property({
  cases: [1, 2],
  name: "accepts leading non-empty variadic tuples as evidence",
  run: (n) => leadingTuple(n),
  spec: ["evidence.prop.tuples.leading"],
  want: (n) => leadingTuple(n),
});

property({
  cases: [1, 2],
  name: "accepts trailing non-empty variadic tuples as evidence",
  run: (n) => trailingTuple(n),
  spec: ["evidence.prop.tuples.trailing"],
  want: (n) => trailingTuple(n),
});

property({
  cases: [0, 3],
  name: "accepts structured objects with array fields as evidence",
  run: (n) => wrappedItems(n),
  spec: ["evidence.prop.object-with-array"],
  want: (n) => wrappedItems(n),
});

class PrivateOnly {
  private readonly value: number;
  constructor(value: number) {
    this.value = value;
  }
}

class ProtectedOnly {
  protected readonly value: number;
  constructor(value: number) {
    this.value = value;
  }
}

class HashPrivateOnly {
  readonly #value: number;
  constructor(value: number) {
    this.#value = value;
  }
  read(): number {
    return this.#value;
  }
}

class Money {
  readonly currency: string;
  private readonly cents: number;
  constructor(currency: string, cents: number) {
    this.currency = currency;
    this.cents = cents;
  }
}

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
type Assert<T extends true> = T;

type _AssertImmutablePrivateOnly = Assert<Equal<Immutable<PrivateOnly>, PrivateOnly>>;
type _AssertImmutableProtectedOnly = Assert<Equal<Immutable<ProtectedOnly>, ProtectedOnly>>;
type _AssertImmutableHashPrivateOnly = Assert<Equal<Immutable<HashPrivateOnly>, HashPrivateOnly>>;
type _AssertImmutableMoney = Assert<Equal<Immutable<Money>, Money>>;
type _AssertImmutableNestedMoney = Assert<
  Equal<
    Immutable<{ amount: Money; tags: string[] }>,
    { readonly amount: Money; readonly tags: readonly string[] }
  >
>;

property({
  cases: [100, 250],
  name: "preserves nominal class instances at the top level",
  run: (n) => new Money("USD", n),
  spec: ["evidence.prop.nominal"],
  want: (n) => new Money("USD", n),
});

property({
  cases: [1, 2],
  name: "preserves nominal classes with public observable fields",
  run: (n) => ({
    hashPrivate: new HashPrivateOnly(n).read(),
    privateOnly: n,
    protectedOnly: n,
  }),
  spec: ["evidence.prop.nominal-kinds"],
  want: (n) => ({
    hashPrivate: n,
    privateOnly: n,
    protectedOnly: n,
  }),
});

property({
  cases: [100, 250],
  name: "preserves nested nominal classes while mapping sibling mutable arrays to readonly",
  run: (n) => ({
    amount: new Money("USD", n),
    tags: ["usd", String(n)].map((tag) => tag.toUpperCase()),
  }),
  spec: ["evidence.prop.nominal-nested"],
  want: (n) => ({
    amount: new Money("USD", n),
    tags: n === 100 ? ["USD", "100"] : ["USD", "250"],
  }),
});

interface RecursiveNode {
  label?: string;
  children: RecursiveNode[];
}

const makeTree = (n: number): RecursiveNode =>
  n > 0 ? { children: [{ children: [] }], label: `node-${n}` } : { children: [] };

property({
  cases: [0, 2],
  name: "supports recursive interfaces with optional properties under exactOptionalPropertyTypes",
  run: (n) => makeTree(n),
  spec: ["evidence.prop.recursive-optional"],
  want: (n) => (n > 0 ? { children: [{ children: [] }], label: `node-${n}` } : { children: [] }),
});


interface MutableEntry {
  tags: string[];
}

interface ReadonlyEntry {
  readonly tags: readonly string[];
}

property({
  cases: ["alpha", "beta"],
  name: "accepts ReadonlyMap with nested readonly values when run returns mutable Map",
  run: (key): Map<string, MutableEntry> => new Map([[key, { tags: [key, key.toUpperCase()] }]]),
  spec: ["evidence.prop.map-readonly"],
  want: (key): ReadonlyMap<string, ReadonlyEntry> =>
    new Map([[key, { tags: [key, key.toUpperCase()] } as const]]),
});

property({
  cases: ["alpha", "beta"],
  name: "accepts ReadonlySet with nested readonly values when run returns mutable Set",
  run: (tag): Set<MutableEntry> => new Set([{ tags: [tag, tag.toUpperCase()] }]),
  spec: ["evidence.prop.set-readonly"],
  want: (tag): ReadonlySet<ReadonlyEntry> =>
    new Set([{ tags: [tag, tag.toUpperCase()] } as const]),
});

property({
  cases: ["alpha", "beta"],
  name: "accepts nested ReadonlyMap of ReadonlySet and preserves mutable Map/Set compatibility",
  run: (key): {
    nested: Map<string, Set<MutableEntry>>;
    plain: Map<string, number>;
  } => ({
    nested: new Map([[key, new Set([{ tags: [key] }])]]),
    plain: new Map([[key, key.length]]),
  }),
  spec: ["evidence.prop.collections-nested"],
  want: (key): {
    readonly nested: ReadonlyMap<string, ReadonlySet<ReadonlyEntry>>;
    readonly plain: Map<string, number>;
  } => ({
    nested: new Map([[key, new Set([{ tags: [key] } as const])]]),
    plain: new Map([[key, key.length]]),
  }),
});

property({
  cases: [true, false],
  name: "distributes Immutable over Map | Set unions",
  run: (useMap): Map<string, MutableEntry> | Set<MutableEntry> =>
    useMap
      ? new Map([["k", { tags: ["a"] }]])
      : new Set([{ tags: ["b"] }]),
  spec: ["evidence.prop.collections-union"],
  want: (useMap): ReadonlyMap<string, ReadonlyEntry> | ReadonlySet<ReadonlyEntry> =>
    useMap
      ? new Map([["k", { tags: ["a"] } as const]])
      : new Set([{ tags: ["b"] } as const]),
});

custom.property({
  cases: ["alpha", "beta"],
  name: "accepts ReadonlyMap and ReadonlySet in createDialect property",
  run: (word): {
    entries: Map<string, MutableEntry>;
    seen: Set<string>;
  } => ({
    entries: new Map([[word, { tags: [word.toUpperCase()] }]]),
    seen: new Set([word]),
  }),
  spec: ["custom.spec.2"],
  want: (word): {
    readonly entries: ReadonlyMap<string, ReadonlyEntry>;
    readonly seen: ReadonlySet<string>;
  } => ({
    entries: new Map([[word, { tags: [word.toUpperCase()] } as const]]),
    seen: new Set([word]),
  }),
});


const widerUnionHelper = (n: number): { readonly n: number; readonly status: "ok" | "err" } => ({
  n,
  status: "ok",
});

const widerStringHelper = (n: number): { readonly n: number; readonly status: string } => ({
  n,
  status: "ok",
});

property({
  cases: [1, 2],
  name: "accepts wider union helper return type in property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["evidence.prop.wider-union"],
  want: (n) => widerUnionHelper(n),
});

property({
  cases: [1, 2],
  name: "accepts wider string helper return type in property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["evidence.prop.wider-string"],
  want: (n) => widerStringHelper(n),
});

custom.property({
  cases: [1, 2],
  name: "accepts wider union helper return type in createDialect property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["custom.spec.2"],
  want: (n) => widerUnionHelper(n),
});

custom.property({
  cases: [1, 2],
  name: "accepts wider string helper return type in createDialect property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["custom.spec.2"],
  want: (n) => widerStringHelper(n),
});

class Box<T> {
  readonly value: T;
  private readonly brand = "box";
  constructor(value: T) {
    this.value = value;
  }
}

property({
  cases: ["alpha", "beta"],
  name: "accepts generic nominal class narrowing in want",
  run: (label): Box<number | string> => new Box(label),
  spec: ["evidence.prop.nominal-generic-narrow"],
  want: (label): Box<string> => new Box(label),
});

property({
  cases: [1, 2],
  name: "accepts ReadonlyMap with structured object keys and ReadonlySet elements",
  run: (id): {
    readonly byKey: Map<{ id: number }, MutableEntry>;
    readonly items: Set<MutableEntry>;
  } => ({
    byKey: new Map([[{ id }, { tags: [String(id)] }]]),
    items: new Set([{ tags: [String(id)] }]),
  }),
  spec: ["evidence.prop.collections-structured-keys"],
  want: (id): {
    readonly byKey: ReadonlyMap<{ readonly id: number }, ReadonlyEntry>;
    readonly items: ReadonlySet<ReadonlyEntry>;
  } => ({
    byKey: new Map([[{ id }, { tags: [String(id)] } as const]]),
    items: new Set([{ tags: [String(id)] } as const]),
  }),
});

type DiscriminatedOutcome =
  | { readonly kind: "ok"; readonly value: number }
  | { readonly kind: "err"; readonly message: string };

property({
  cases: [0, 1],
  name: "accepts unannotated discriminated-union ternary in want",
  run: (n): DiscriminatedOutcome =>
    n > 0 ? { kind: "ok", value: n } : { kind: "err", message: "zero" },
  spec: ["evidence.prop.discriminated-union-ternary"],
  want: (n) =>
    n > 0 ? { kind: "ok" as const, value: n } : { kind: "err" as const, message: "zero" },
});

type BranchPair =
  | { readonly a: number }
  | { readonly b: string };

property({
  cases: [0, 1],
  name: "accepts unannotated union ternary with disjoint keys in want",
  run: (n): BranchPair => (n > 0 ? { a: n } : { b: "zero" }),
  spec: ["evidence.prop.disjoint-union-ternary"],
  want: (n) => (n > 0 ? { a: n } : { b: "zero" }),
});

const pre: (expectTruthy: boolean) => asserts expectTruthy = arb.pre;

property({
  arb: arb.integer({ max: 1000, min: -1000 }),
  name: "records distinct inputs across arb.pre rejections in run",
  run: (n) => {
    pre(n % 2 === 0);
    return { half: n / 2, isEven: true };
  },
  seed: 42,
  spec: ["evidence.prop.arb.pre.run"],
  want: (n) => ({ half: n / 2, isEven: true }),
});

property({
  arb: arb.integer({ max: 1000, min: -1000 }),
  name: "records distinct inputs across arb.pre rejections in want",
  run: (n) => ({ half: n / 2, isEven: n % 2 === 0 }),
  seed: 42,
  spec: ["evidence.prop.arb.pre.want"],
  want: (n) => {
    pre(n % 2 === 0);
    return { half: n / 2, isEven: true };
  },
});

type Heading = { label: string };
type Detail = { label: string; count: number };
type PositionedRows = {
  prefix: readonly [Heading, ...Detail[]];
  suffix: readonly [...Detail[], Heading];
  both: readonly [Heading, ...Detail[], Heading];
  optional: readonly [Heading?, ...Detail[]];
};

property({
  cases: [1, 2],
  name: "matches fixed tuple positions, open rest, and optional presence",
  run: (n): PositionedRows => ({
    prefix: [{ label: "heading" }, { label: "line", count: n }],
    suffix: [{ label: "line", count: n }, { label: "footer" }],
    both: [{ label: "heading" }, { label: "line", count: n }, { label: "footer" }],
    optional: n === 1 ? [] : [{ label: "heading" }, { label: "line", count: n }],
  }),
  spec: ["evidence.prop.arrays.variadic-positions"],
  want: (n) => ({
    prefix: [{ label: "heading" }, { label: "line", count: n }],
    suffix: [{ label: "line", count: n }, { label: "footer" }],
    both: [{ label: "heading" }, { label: "line", count: n }, { label: "footer" }],
    optional: n === 1 ? [] as const : [{ label: "heading" }, { label: "line", count: n }] as const,
  } as const),
});

property({
  cases: [1, 2],
  name: "augmented Buffer callbacks retain the original metadata, shared slices do not",
  run: (n) => {
    const original = Object.assign(Buffer.from([n]), { metadata: { label: "original" } });
    const receivers: boolean[] = [];
    original.forEach((_byte, _index, receiver) => { receivers.push(receiver === original); });
    const slice = original.slice(0, 1);
    const subarray = original.subarray(0, 1);
    return {
      originalReceiver: receivers.length === 1 && receivers[0] === true,
      sliceMetadata: Object.hasOwn(slice, "metadata"),
      subarrayMetadata: Object.hasOwn(subarray, "metadata"),
      sharedBacking: slice.buffer === original.buffer && subarray.buffer === original.buffer,
      bytes: [slice.readUInt8(0), subarray.readUInt8(0)],
    };
  },
  spec: ["evidence.prop.buffer.shared-view-shape"],
  want: (n) => ({
    originalReceiver: true,
    sliceMetadata: false,
    subarrayMetadata: false,
    sharedBacking: true,
    bytes: [n, n],
  }),
});

const mutablePropertyCases: [number, number, ...number[]] = [10, 20, 30];
const observedMutatedCases: number[] = [];

property({
  cases: mutablePropertyCases,
  name: "snapshots finite cases at registration so clearing the caller array cannot drop executions",
  run: (n) => {
    observedMutatedCases.push(n);
    return { count: observedMutatedCases.length, n };
  },
  spec: ["evidence.property.cases-snapshot"],
  want: (n) => ({ count: n / 10, n }),
});

mutablePropertyCases.splice(0, mutablePropertyCases.length);

property({
  cases: [1, 2, 3],
  name: "timeout 0 disables custom deadline in property cases",
  run: (n) => ({ doubled: n * 2 }),
  spec: ["evidence.property.timeout-zero-cases"],
  timeout: 0,
  want: (n) => ({ doubled: n * 2 }),
});

property({
  arb: arb.integer({ max: 1000, min: 1 }),
  name: "timeout 0 disables custom deadline and fast-check interrupt in property arb",
  run: (n) => ({ doubled: n * 2 }),
  spec: ["evidence.property.timeout-zero-arb"],
  timeout: 0,
  want: (n) => ({ doubled: n * 2 }),
});

class SecretInputMap<K, V> extends Map<K, V> {
  #secret: number;
  constructor(entries: Iterable<readonly [K, V]>, secret: number) {
    super(entries);
    this.#secret = secret;
  }
  readSecret(): number { return this.#secret; }
  [fc.cloneMethod](): SecretInputMap<K, V> { return new SecretInputMap(this, this.#secret); }
}

class OpaqueInputBox {
  #secret: number;
  constructor(secret: number) { this.#secret = secret; }
  readSecret(): number { return this.#secret; }
}

const makeTaggedMap = (tag: number) =>
  Object.defineProperty(new Map([["x", 3]]), "tag", { value: tag, enumerable: false });

const makeTaggedEntryMap = (tag: number) =>
  new Map([["x", Object.defineProperty({ n: 3 }, "tag", { value: tag, enumerable: false })]]);

const makeOneCycle = (): { self?: unknown } => {
  const obj: { self?: unknown } = {};
  obj.self = obj;
  return obj;
};

const makeTwoCycle = (): { self?: unknown } => {
  const inner: { self?: unknown } = {};
  const outer: { self?: unknown } = { self: inner };
  inner.self = outer;
  return outer;
};

const makeLinkedUrlCase = (linked: boolean) => {
  const url = new URL("https://example.test/?q=1");
  return { linked, url, params: linked ? url.searchParams : new URLSearchParams(url.searchParams) };
};

property({
  cases: [1, 1, 2],
  name: "accepts finite cases containing duplicates when at least 2 distinct inputs exist",
  run: (n) => ({ value: n }),
  spec: ["evidence.property.finite-mixed-duplicates"],
  want: (n) => ({ value: n }),
});

property({
  cases: [new SecretInputMap([["x", 3]], 1), new SecretInputMap([["x", 3]], 2)],
  name: "accepts Map subclasses with equal entries and distinct private values via cloneMethod",
  run: (m) => ({ value: m.get("x"), secret: m.readSecret() }),
  spec: ["evidence.property.finite-clone-method-map"],
  want: (m) => ({ value: 3, secret: m.readSecret() }),
});

property({
  cases: [makeTaggedMap(1), makeTaggedMap(2)],
  name: "accepts Maps with equal entries and distinct non-enumerable own tags",
  run: (m) => ({ value: m.get("x"), tag: (m as unknown as { tag: number }).tag }),
  spec: ["evidence.property.finite-map-own-tag"],
  want: (m) => ({ value: 3, tag: (m as unknown as { tag: number }).tag }),
});

property({
  cases: [makeTaggedEntryMap(1), makeTaggedEntryMap(2)],
  name: "accepts Maps with equal visible entries and distinct non-enumerable entry tags",
  run: (m) => ({ tag: (m.get("x") as unknown as { tag: number }).tag }),
  spec: ["evidence.property.finite-map-entry-tag"],
  want: (m) => ({ tag: (m.get("x") as unknown as { tag: number }).tag }),
});

property({
  cases: [new OpaqueInputBox(1), new OpaqueInputBox(2)],
  name: "accepts distinct opaque custom class instances",
  run: (box) => ({ isOpaque: box instanceof OpaqueInputBox }),
  spec: ["evidence.property.finite-opaque-custom"],
  want: () => ({ isOpaque: true }),
});

property({
  cases: [makeOneCycle(), makeTwoCycle()],
  name: "accepts cyclic graphs with different cycle lengths",
  run: (node) => ({ selfCycle: node.self === node }),
  spec: ["evidence.property.finite-cycles"],
  want: (node) => ({ selfCycle: node.self === node }),
});

property({
  cases: [(() => { const leaf = { v: 1 }; return { left: leaf, right: leaf }; })(), { left: { v: 1 }, right: { v: 1 } }],
  name: "accepts objects differing only by internal aliasing",
  run: (pair) => ({ aliased: pair.left === pair.right }),
  spec: ["evidence.property.finite-aliasing"],
  want: (pair) => ({ aliased: pair.left === pair.right }),
});

property({
  cases: [makeLinkedUrlCase(true), makeLinkedUrlCase(false)],
  name: "accepts URL pairs differing only by searchParams linkage",
  run: (entry) => ({ linked: entry.params === entry.url.searchParams }),
  spec: ["evidence.property.finite-url-link"],
  want: (entry) => ({ linked: entry.linked }),
});

const ResizableArrayBufferCtor = ArrayBuffer as unknown as new (
  byteLength: number,
  options?: { readonly maxByteLength?: number }
) => ArrayBuffer & { resize(n: number): void };

const GrowableSharedArrayBufferCtor = SharedArrayBuffer as unknown as new (
  byteLength: number,
  options?: { readonly maxByteLength?: number }
) => SharedArrayBuffer & { grow(n: number): void };

const origResizableUint8Tracking = new Uint8Array(new ResizableArrayBufferCtor(4, { maxByteLength: 8 }));
const origResizableUint8Fixed = new Uint8Array(new ResizableArrayBufferCtor(4, { maxByteLength: 8 }), 0, 4);
const origResizableDataViewTracking = new DataView(new ResizableArrayBufferCtor(4, { maxByteLength: 8 }));
const origResizableDataViewFixed = new DataView(new ResizableArrayBufferCtor(4, { maxByteLength: 8 }), 0, 4);
const origGrowableUint8Tracking = new Uint8Array(new GrowableSharedArrayBufferCtor(4, { maxByteLength: 8 }));
const origGrowableUint8Fixed = new Uint8Array(new GrowableSharedArrayBufferCtor(4, { maxByteLength: 8 }), 0, 4);
const origGrowableDataViewTracking = new DataView(new GrowableSharedArrayBufferCtor(4, { maxByteLength: 8 }));
const origGrowableDataViewFixed = new DataView(new GrowableSharedArrayBufferCtor(4, { maxByteLength: 8 }), 0, 4);

const independentResizedLength = (view: Uint8Array | DataView, growable: boolean): number => {
  const copy = structuredClone(view);
  if (growable) {
    (copy.buffer as SharedArrayBuffer & { grow(n: number): void }).grow(8);
  } else {
    (copy.buffer as ArrayBuffer & { resize(n: number): void }).resize(8);
  }
  return copy.byteLength;
};

property({
  cases: [origResizableUint8Tracking, origResizableUint8Fixed],
  name: "accepts tracking vs fixed Uint8Array views over resizable ArrayBuffer",
  run: (view) => {
    const before = view.byteLength;
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(8);
    return {
      after: view.byteLength,
      before,
      originalsUntouched: origResizableUint8Tracking.byteLength === 4 && origResizableUint8Fixed.byteLength === 4,
    };
  },
  spec: ["evidence.property.finite-resizable-uint8"],
  want: (view) => ({
    after: independentResizedLength(view as unknown as Uint8Array, false),
    before: 4,
    originalsUntouched: true,
  }),
});

property({
  cases: [origResizableDataViewTracking, origResizableDataViewFixed],
  name: "accepts tracking vs fixed DataView views over resizable ArrayBuffer",
  run: (view) => {
    const before = view.byteLength;
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(8);
    return {
      after: view.byteLength,
      before,
      originalsUntouched: origResizableDataViewTracking.byteLength === 4 && origResizableDataViewFixed.byteLength === 4,
    };
  },
  spec: ["evidence.property.finite-resizable-dataview"],
  want: (view) => ({
    after: independentResizedLength(view as unknown as DataView, false),
    before: 4,
    originalsUntouched: true,
  }),
});

property({
  cases: [origGrowableUint8Tracking, origGrowableUint8Fixed],
  name: "accepts tracking vs fixed Uint8Array views over growable SharedArrayBuffer",
  run: (view) => {
    const before = view.byteLength;
    (view.buffer as SharedArrayBuffer & { grow(n: number): void }).grow(8);
    return {
      after: view.byteLength,
      before,
      originalsUntouched: origGrowableUint8Tracking.byteLength === 4 && origGrowableUint8Fixed.byteLength === 4,
    };
  },
  spec: ["evidence.property.finite-growable-uint8"],
  want: (view) => ({
    after: independentResizedLength(view as unknown as Uint8Array, true),
    before: 4,
    originalsUntouched: true,
  }),
});

property({
  cases: [origGrowableDataViewTracking, origGrowableDataViewFixed],
  name: "accepts tracking vs fixed DataView views over growable SharedArrayBuffer",
  run: (view) => {
    const before = view.byteLength;
    (view.buffer as SharedArrayBuffer & { grow(n: number): void }).grow(8);
    return {
      after: view.byteLength,
      before,
      originalsUntouched: origGrowableDataViewTracking.byteLength === 4 && origGrowableDataViewFixed.byteLength === 4,
    };
  },
  spec: ["evidence.property.finite-growable-dataview"],
  want: (view) => ({
    after: independentResizedLength(view as unknown as DataView, true),
    before: 4,
    originalsUntouched: true,
  }),
});

const makeShrunkDataView = (byteOffset: number, byteLength?: number): DataView => {
  const ab = new ResizableArrayBufferCtor(8, { maxByteLength: 16 });
  const view = byteLength === undefined ? new DataView(ab, byteOffset) : new DataView(ab, byteOffset, byteLength);
  ab.resize(2);
  return view;
};

const makeShrunkUint8 = (byteOffset: number, length?: number): Uint8Array => {
  const ab = new ResizableArrayBufferCtor(8, { maxByteLength: 16 });
  const view = length === undefined ? new Uint8Array(ab, byteOffset) : new Uint8Array(ab, byteOffset, length);
  ab.resize(2);
  return view;
};

const origOobDataViewFixed = makeShrunkDataView(4, 3);
const origOobDataViewTracking = makeShrunkDataView(4);
const origOobUint8Fixed = makeShrunkUint8(4, 3);
const origOobUint8Tracking = makeShrunkUint8(4);

const isDataViewOob = (view: { readonly byteOffset: number; readonly byteLength: number }): boolean => {
  let offsetThrows = false;
  let lengthThrows = false;
  try {
    void view.byteOffset;
  } catch (err) {
    offsetThrows = err instanceof TypeError;
  }
  try {
    void view.byteLength;
  } catch (err) {
    lengthThrows = err instanceof TypeError;
  }
  return offsetThrows && lengthThrows;
};

property({
  cases: [origOobDataViewFixed, origOobDataViewTracking],
  name: "accepts shrunk OOB fixed vs length-tracking DataView views over resizable ArrayBuffer",
  run: (view) => {
    const beforeOob = isDataViewOob(view);
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteLength: view.byteLength,
      afterByteOffset: view.byteOffset,
      beforeOob,
      originalsUntouched: origOobDataViewFixed.buffer.byteLength === 2 && origOobDataViewTracking.buffer.byteLength === 2,
    };
  },
  spec: ["evidence.property.finite-resizable-dataview-oob"],
  want: (view) => {
    const beforeOob = isDataViewOob(view);
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteLength: view.byteLength,
      afterByteOffset: view.byteOffset,
      beforeOob,
      originalsUntouched: true,
    };
  },
});

property({
  cases: [origOobUint8Fixed, origOobUint8Tracking],
  name: "accepts shrunk OOB fixed vs length-tracking Uint8Array views over resizable ArrayBuffer",
  run: (view) => {
    const beforeZero = view.byteOffset === 0 && view.length === 0;
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteOffset: view.byteOffset,
      afterLength: view.length,
      beforeZero,
      originalsUntouched: origOobUint8Fixed.buffer.byteLength === 2 && origOobUint8Tracking.buffer.byteLength === 2,
    };
  },
  spec: ["evidence.property.finite-resizable-uint8-oob"],
  want: (view) => {
    const beforeZero = view.byteOffset === 0 && view.length === 0;
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteOffset: view.byteOffset,
      afterLength: view.length,
      beforeZero,
      originalsUntouched: true,
    };
  },
});

property({
  cases: [makeShrunkDataView(4, 3), makeShrunkDataView(4, 4), makeShrunkDataView(5, 3)],
  name: "distinguishes shrunk OOB fixed DataView views by hidden offset and fixed byteLength",
  run: (view) => {
    const beforeOob = isDataViewOob(view);
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteLength: view.byteLength,
      afterByteOffset: view.byteOffset,
      beforeOob,
    };
  },
  spec: ["evidence.property.finite-resizable-dataview-oob-bounds"],
  want: (view) => {
    const beforeOob = isDataViewOob(view);
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteLength: view.byteLength,
      afterByteOffset: view.byteOffset,
      beforeOob,
    };
  },
});

property({
  cases: [makeShrunkUint8(4, 3), makeShrunkUint8(2, 3), makeShrunkUint8(4, 4)],
  name: "distinguishes shrunk OOB fixed Uint8Array views by hidden offset and fixed length",
  run: (view) => {
    const beforeZero = view.byteOffset === 0 && view.length === 0;
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteOffset: view.byteOffset,
      afterLength: view.length,
      beforeZero,
    };
  },
  spec: ["evidence.property.finite-resizable-uint8-oob-bounds"],
  want: (view) => {
    const beforeZero = view.byteOffset === 0 && view.length === 0;
    (view.buffer as ArrayBuffer & { resize(n: number): void }).resize(10);
    return {
      afterByteOffset: view.byteOffset,
      afterLength: view.length,
      beforeZero,
    };
  },
});
