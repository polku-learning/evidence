import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { SyncOnlyError, assertEvidenceEqual, assertSyncWantValue } from "../src/compare.js";
import { mintRuntimeBoundary } from "../src/harness.js";
import { property, scenario } from "../src/index.js";

class MyArray<T> extends Array<T> {}
class MyMap<K, V> extends Map<K, V> {}
class MySet<T> extends Set<T> {}

class GuardedMap<K, V> extends Map<K, V> {
  static allowSet = true;

  override set(key: K, value: V): this {
    if (!GuardedMap.allowSet) {
      throw new Error("GuardedMap.prototype.set must not be called during materialization");
    }
    return super.set(key, value);
  }
}

class GuardedSet<T> extends Set<T> {
  static allowAdd = true;

  override add(value: T): this {
    if (!GuardedSet.allowAdd) {
      throw new Error("GuardedSet.prototype.add must not be called during materialization");
    }
    return super.add(value);
  }
}

const hiddenSymbol = Symbol("hidden");

const attachThrowingNonEnumerableGetters = <T extends object>(target: T): T => {
  Object.defineProperty(target, "hidden", {
    configurable: true,
    enumerable: false,
    get() {
      throw new Error("non-enumerable string getter must not be invoked");
    },
  });
  Object.defineProperty(target, hiddenSymbol, {
    configurable: true,
    enumerable: false,
    get() {
      throw new Error("non-enumerable symbol getter must not be invoked");
    },
  });
  return target;
};

describe("materializeObserved collection subclass prototypes", () => {
  it("rejects Array subclass vs base Array with identical elements", () => {
    expect(() => assertEvidenceEqual(new MyArray(1, 2), [1, 2])).toThrow(/Evidence mismatch/);
    expect(() => assertEvidenceEqual([1, 2], new MyArray(1, 2))).toThrow(/Evidence mismatch/);
    expect(() => assertEvidenceEqual({ items: new MyArray(1, 2) }, { items: [1, 2] })).toThrow(/Evidence mismatch/);
  });

  it("rejects Map subclass vs base Map with identical entries", () => {
    expect(() => assertEvidenceEqual(new MyMap([["a", 1]]), new Map([["a", 1]]))).toThrow(/Evidence mismatch/);
    expect(() => assertEvidenceEqual(new Map([["a", 1]]), new MyMap([["a", 1]]))).toThrow(/Evidence mismatch/);
    expect(() => assertEvidenceEqual({ map: new MyMap([["a", 1]]) }, { map: new Map([["a", 1]]) })).toThrow(
      /Evidence mismatch/
    );
  });

  it("rejects Set subclass vs base Set with identical values", () => {
    expect(() => assertEvidenceEqual(new MySet([1, 2]), new Set([1, 2]))).toThrow(/Evidence mismatch/);
    expect(() => assertEvidenceEqual(new Set([1, 2]), new MySet([1, 2]))).toThrow(/Evidence mismatch/);
    expect(() => assertEvidenceEqual({ set: new MySet([1, 2]) }, { set: new Set([1, 2]) })).toThrow(/Evidence mismatch/);
  });

  it("passes when both actual and expected share the same collection subclass prototype and contents", () => {
    assertEvidenceEqual(new MyArray(1, 2), new MyArray(1, 2));
    assertEvidenceEqual(new MyMap([["a", 1]]), new MyMap([["a", 1]]));
    assertEvidenceEqual(new MySet([1, 2]), new MySet([1, 2]));
  });

  it("populates copied Map and Set subclasses via intrinsic prototype mutators", () => {
    GuardedMap.allowSet = true;
    const actualMap = new GuardedMap([["k", 1]]);
    const expectedMap = new GuardedMap([["k", 1]]);
    GuardedMap.allowSet = false;
    try {
      assertEvidenceEqual(actualMap, expectedMap);
      expect(() => assertEvidenceEqual(actualMap, new Map([["k", 1]]))).toThrow(/Evidence mismatch/);
    } finally {
      GuardedMap.allowSet = true;
    }

    GuardedSet.allowAdd = true;
    const actualSet = new GuardedSet([1, 2]);
    const expectedSet = new GuardedSet([1, 2]);
    GuardedSet.allowAdd = false;
    try {
      assertEvidenceEqual(actualSet, expectedSet);
      expect(() => assertEvidenceEqual(actualSet, new Set([1, 2]))).toThrow(/Evidence mismatch/);
    } finally {
      GuardedSet.allowAdd = true;
    }
  });
});

describe("materializeObserved non-enumerable own property descriptors", () => {
  it("skips non-enumerable throwing getters on plain objects", () => {
    const actual = attachThrowingNonEnumerableGetters({ ok: 1 });
    const expected = attachThrowingNonEnumerableGetters({ ok: 1 });
    assertEvidenceEqual(actual, expected);
    assertEvidenceEqual(actual, { ok: 1 });
    assertEvidenceEqual({ ok: 1 }, expected);
  });

  it("skips non-enumerable throwing getters on Array instances", () => {
    const actual = attachThrowingNonEnumerableGetters([1, 2]);
    const expected = attachThrowingNonEnumerableGetters([1, 2]);
    assertEvidenceEqual(actual, expected);
    assertEvidenceEqual(actual, [1, 2]);
    assertEvidenceEqual([1, 2], expected);
  });

  it("skips non-enumerable throwing getters on Map instances", () => {
    const actual = attachThrowingNonEnumerableGetters(new Map([["a", 1]]));
    const expected = attachThrowingNonEnumerableGetters(new Map([["a", 1]]));
    assertEvidenceEqual(actual, expected);
    assertEvidenceEqual(actual, new Map([["a", 1]]));
    assertEvidenceEqual(new Map([["a", 1]]), expected);
  });

  it("skips non-enumerable throwing getters on Set instances", () => {
    const actual = attachThrowingNonEnumerableGetters(new Set([1, 2]));
    const expected = attachThrowingNonEnumerableGetters(new Set([1, 2]));
    assertEvidenceEqual(actual, expected);
    assertEvidenceEqual(actual, new Set([1, 2]));
    assertEvidenceEqual(new Set([1, 2]), expected);
  });

  it("still evaluates enumerable own getters once and rejects hidden thenables", () => {
    let reads = 0;
    const actual = {
      get count() {
        reads += 1;
        return reads;
      },
    };
    assertEvidenceEqual(actual, { count: 1 });
    expect(reads).toBe(1);

    const pending = new Promise<never>(() => {});
    expect(() =>
      assertEvidenceEqual(
        {
          get value() {
            return pending;
          },
        },
        { value: 1 }
      )
    ).toThrow(SyncOnlyError);
  });
});

class TaggedArray<T> extends Array<T> {
  #tag: string;
  constructor(tag: string, ...items: T[]) {
    super(...items);
    this.#tag = tag;
  }
  get [Symbol.toStringTag](): string {
    return this.#tag;
  }
}

class TaggedMap<K, V> extends Map<K, V> {
  #tag: string;
  constructor(tag: string, entries?: readonly (readonly [K, V])[] | null) {
    super(entries);
    this.#tag = tag;
  }
  get [Symbol.toStringTag](): string {
    return this.#tag;
  }
}

class TaggedSet<T> extends Set<T> {
  #tag: string;
  constructor(tag: string, values?: readonly T[] | null) {
    super(values);
    this.#tag = tag;
  }
  get [Symbol.toStringTag](): string {
    return this.#tag;
  }
}

describe("materializeObserved private-field inherited getters on collection subclasses (#145)", () => {
  it("accepts matching Array/Map/Set subclasses with private-field Symbol.toStringTag getters and rejects mismatches", () => {
    assertEvidenceEqual({ a: new TaggedArray("ActualArray", 1, 2) }, { a: new TaggedArray("ActualArray", 1, 2) });
    assertEvidenceEqual({ a: new TaggedMap("ActualMap", [["x", 1]]) }, { a: new TaggedMap("ActualMap", [["x", 1]]) });
    assertEvidenceEqual({ a: new TaggedSet("ActualSet", [1, 2]) }, { a: new TaggedSet("ActualSet", [1, 2]) });

    // Differing private-backed tags on the same subclass must still reject without throwing TypeError.
    expect(() =>
      assertEvidenceEqual({ a: new TaggedArray("TagA", 1, 2) }, { a: new TaggedArray("TagB", 1, 2) })
    ).toThrow(/Evidence mismatch/);
    expect(() =>
      assertEvidenceEqual({ a: new TaggedMap("TagA", [["x", 1]]) }, { a: new TaggedMap("TagB", [["x", 1]]) })
    ).toThrow(/Evidence mismatch/);
    expect(() =>
      assertEvidenceEqual({ a: new TaggedSet("TagA", [1, 2]) }, { a: new TaggedSet("TagB", [1, 2]) })
    ).toThrow(/Evidence mismatch/);

    // Subclass vs base container must still reject without throwing TypeError.
    expect(() => assertEvidenceEqual({ a: new TaggedArray("ActualArray", 1, 2) }, { a: [1, 2] })).toThrow(
      /Evidence mismatch/
    );
    expect(() =>
      assertEvidenceEqual({ a: new TaggedMap("ActualMap", [["x", 1]]) }, { a: new Map([["x", 1]]) })
    ).toThrow(/Evidence mismatch/);
    expect(() => assertEvidenceEqual({ a: new TaggedSet("ActualSet", [1, 2]) }, { a: new Set([1, 2]) })).toThrow(
      /Evidence mismatch/
    );
  });

  it("preserves single-read eager assertSyncWantValue snapshot semantics for private-field ordinary then getters", () => {
    let arrayReads = 0;
    class ThenArray<T> extends Array<T> {
      #value = 7;
      get then(): number {
        arrayReads += 1;
        return this.#value;
      }
    }
    const expectedArr = new ThenArray(1, 2);
    const actualArr = new ThenArray(1, 2);
    const arrSnapshot = assertSyncWantValue({ value: expectedArr });
    expect(arrayReads).toBe(1);
    assertEvidenceEqual({ value: actualArr }, arrSnapshot);
    expect(arrayReads).toBe(2);
    expect(() => assertEvidenceEqual({ value: [1, 2] }, arrSnapshot)).toThrow(/Evidence mismatch/);
    expect(arrayReads).toBe(2);

    let mapReads = 0;
    class ThenMap<K, V> extends Map<K, V> {
      #value = 7;
      get then(): number {
        mapReads += 1;
        return this.#value;
      }
    }
    const expectedMap = new ThenMap([["one", 1]]);
    const actualMap = new ThenMap([["one", 1]]);
    const mapSnapshot = assertSyncWantValue({ value: expectedMap });
    expect(mapReads).toBe(1);
    assertEvidenceEqual({ value: actualMap }, mapSnapshot);
    expect(mapReads).toBe(2);
    expect(() => assertEvidenceEqual({ value: new Map([["one", 1]]) }, mapSnapshot)).toThrow(/Evidence mismatch/);
    expect(mapReads).toBe(2);

    let setReads = 0;
    class ThenSet<T> extends Set<T> {
      #value = 7;
      get then(): number {
        setReads += 1;
        return this.#value;
      }
    }
    const expectedSet = new ThenSet([1, 2]);
    const actualSet = new ThenSet([1, 2]);
    const setSnapshot = assertSyncWantValue({ value: expectedSet });
    expect(setReads).toBe(1);
    assertEvidenceEqual({ value: actualSet }, setSnapshot);
    expect(setReads).toBe(2);
    expect(() => assertEvidenceEqual({ value: new Set([1, 2]) }, setSnapshot)).toThrow(/Evidence mismatch/);
    expect(setReads).toBe(2);
  });

  it("still rejects real thenable collection subclasses with private-field then getters", () => {
    class AsyncArray<T> extends Array<T> {
      #then = (resolve: (v: number) => void) => resolve(1);
      get then(): (resolve: (v: number) => void) => void {
        return this.#then;
      }
    }
    class AsyncMap<K, V> extends Map<K, V> {
      #then = (resolve: (v: number) => void) => resolve(1);
      get then(): (resolve: (v: number) => void) => void {
        return this.#then;
      }
    }
    class AsyncSet<T> extends Set<T> {
      #then = (resolve: (v: number) => void) => resolve(1);
      get then(): (resolve: (v: number) => void) => void {
        return this.#then;
      }
    }

    expect(() => assertSyncWantValue({ value: new AsyncArray(1) })).toThrow(SyncOnlyError);
    expect(() => assertSyncWantValue({ value: new AsyncMap([["a", 1]]) })).toThrow(SyncOnlyError);
    expect(() => assertSyncWantValue({ value: new AsyncSet([1]) })).toThrow(SyncOnlyError);
    expect(() => assertEvidenceEqual({ value: new AsyncMap([["a", 1]]) }, { value: new Map([["a", 1]]) })).toThrow(
      SyncOnlyError
    );
  });
});

let propertyThenReads = 0;
class PublicThenArray<T> extends Array<T> {
  #value = 7;
  get then(): number {
    propertyThenReads += 1;
    return this.#value;
  }
}
class PublicThenMap<K, V> extends Map<K, V> {
  #value = 7;
  get then(): number {
    propertyThenReads += 1;
    return this.#value;
  }
}
class PublicThenSet<T> extends Set<T> {
  #value = 7;
  get then(): number {
    propertyThenReads += 1;
    return this.#value;
  }
}

property({
  cases: [1, 2],
  name: "accepts matching private-field tagged and ordinary-then collection subclasses through public property()",
  run: (n) => ({
    taggedArray: new TaggedArray("ActualArray", n, n + 1),
    taggedMap: new TaggedMap("ActualMap", [["k", n]]),
    taggedSet: new TaggedSet("ActualSet", [n]),
    thenArray: new PublicThenArray(n),
    thenMap: new PublicThenMap([["k", n]]),
    thenSet: new PublicThenSet([n]),
  }),
  spec: ["evidence.compare.collection-subclass-private-getters.property"],
  want: (n) => ({
    taggedArray: new TaggedArray("ActualArray", n, n + 1),
    taggedMap: new TaggedMap("ActualMap", [["k", n]]),
    taggedSet: new TaggedSet("ActualSet", [n]),
    thenArray: new PublicThenArray(n),
    thenMap: new PublicThenMap([["k", n]]),
    thenSet: new PublicThenSet([n]),
  }),
});

let scenarioThenReads = 0;
class ScenarioThenArray<T> extends Array<T> {
  #value = 7;
  get then(): number {
    scenarioThenReads += 1;
    return this.#value;
  }
}
class ScenarioThenMap<K, V> extends Map<K, V> {
  #value = 7;
  get then(): number {
    scenarioThenReads += 1;
    return this.#value;
  }
}
class ScenarioThenSet<T> extends Set<T> {
  #value = 7;
  get then(): number {
    scenarioThenReads += 1;
    return this.#value;
  }
}

const subclassBoundary = mintRuntimeBoundary({
  close: async () => {},
  kind: "subclass-observation",
  open: async () => ({ ready: true }),
});

scenario({
  boundary: subclassBoundary,
  name: "accepts matching private-field tagged and ordinary-then collection subclasses through public scenario()",
  run: async () => ({
    taggedArray: new TaggedArray("ActualArray", 1, 2),
    taggedMap: new TaggedMap("ActualMap", [["x", 1]]),
    taggedSet: new TaggedSet("ActualSet", [1, 2]),
    thenArray: new ScenarioThenArray(1, 2),
    thenMap: new ScenarioThenMap([["x", 1]]),
    thenSet: new ScenarioThenSet([1, 2]),
  }),
  spec: ["evidence.compare.collection-subclass-private-getters.scenario"],
  want: () => ({
    taggedArray: new TaggedArray("ActualArray", 1, 2),
    taggedMap: new TaggedMap("ActualMap", [["x", 1]]),
    taggedSet: new TaggedSet("ActualSet", [1, 2]),
    thenArray: new ScenarioThenArray(1, 2),
    thenMap: new ScenarioThenMap([["x", 1]]),
    thenSet: new ScenarioThenSet([1, 2]),
  }),
});

describe("public property() and scenario() single-read verification for collection subclass then getters", () => {
  it("read each ordinary inherited then getter once per source instance across property() and scenario()", () => {
    // property(): 2 cases * 3 collection kinds * 2 sides (want + run) = 12 reads
    expect(propertyThenReads).toBe(12);
    // scenario(): 1 run * 3 collection kinds * 2 sides (want + run) = 6 reads
    expect(scenarioThenReads).toBe(6);
  });
});

describe("materializeObserved narrow non-enumerable tag and array-index observation", () => {
  it("reads own non-enumerable Symbol.toStringTag getters once on Array, Map, Set, and plain objects", () => {
    const factories: readonly [string, () => object][] = [
      ["Array", () => [1]],
      ["Map", () => new Map([["k", 1]])],
      ["Set", () => new Set([1])],
      ["PlainObject", () => ({ k: 1 })],
    ];

    for (const [, create] of factories) {
      let diffReads = 0;
      const a = attachThrowingNonEnumerableGetters(create());
      const b = attachThrowingNonEnumerableGetters(create());
      Object.defineProperty(a, Symbol.toStringTag, {
        configurable: true,
        enumerable: false,
        get() {
          diffReads += 1;
          return "A";
        },
      });
      Object.defineProperty(b, Symbol.toStringTag, {
        configurable: true,
        enumerable: false,
        get() {
          diffReads += 1;
          return "B";
        },
      });
      const bSnapshot = assertSyncWantValue(b);
      expect(diffReads).toBe(1);
      expect(() => assertEvidenceEqual(a, bSnapshot)).toThrow(/Evidence mismatch/);
      expect(diffReads).toBe(2);

      let sameReads = 0;
      const c = attachThrowingNonEnumerableGetters(create());
      const d = attachThrowingNonEnumerableGetters(create());
      Object.defineProperty(c, Symbol.toStringTag, {
        configurable: true,
        enumerable: false,
        get() {
          sameReads += 1;
          return "A";
        },
      });
      Object.defineProperty(d, Symbol.toStringTag, {
        configurable: true,
        enumerable: false,
        get() {
          sameReads += 1;
          return "A";
        },
      });
      const dSnapshot = assertSyncWantValue(d);
      expect(sameReads).toBe(1);
      assertEvidenceEqual(c, dSnapshot);
      expect(sameReads).toBe(2);

      // Non-string Symbol.toStringTag values: compare against an independent native oracle
      // using equivalent non-accessor data descriptors so behavior matches both Node 22 and Node 24.
      const nonStringPairs: readonly (readonly [unknown, unknown])[] = [
        [123, 456],
        [123, 123],
        [false, 0],
      ];
      for (const [tagA, tagB] of nonStringPairs) {
        const oracleA = create();
        const oracleB = create();
        Object.defineProperty(oracleA, Symbol.toStringTag, {
          configurable: true,
          enumerable: false,
          value: tagA,
          writable: true,
        });
        Object.defineProperty(oracleB, Symbol.toStringTag, {
          configurable: true,
          enumerable: false,
          value: tagB,
          writable: true,
        });
        const nativeEqual = isDeepStrictEqual(oracleA, oracleB);

        let nonStringReads = 0;
        const e = attachThrowingNonEnumerableGetters(create());
        const f = attachThrowingNonEnumerableGetters(create());
        Object.defineProperty(e, Symbol.toStringTag, {
          configurable: true,
          enumerable: false,
          get() {
            nonStringReads += 1;
            return tagA;
          },
        });
        Object.defineProperty(f, Symbol.toStringTag, {
          configurable: true,
          enumerable: false,
          get() {
            nonStringReads += 1;
            return tagB;
          },
        });
        const fSnapshot = assertSyncWantValue(f);
        expect(nonStringReads).toBe(1);
        if (nativeEqual) {
          assertEvidenceEqual(e, fSnapshot);
        } else {
          expect(() => assertEvidenceEqual(e, fSnapshot)).toThrow(/Evidence mismatch/);
        }
        expect(nonStringReads).toBe(2);
      }
    }
  });

  it("preserves non-string inherited Symbol.toStringTag metadata with single read on Array, Map, and Set subclasses", () => {
    let reads = 0;

    class AnyTagArray<T> extends Array<T> {
      #tag: unknown;
      constructor(tag: unknown, ...items: T[]) {
        super(...items);
        this.#tag = tag;
      }
      get [Symbol.toStringTag](): unknown {
        reads += 1;
        return this.#tag;
      }
    }

    class AnyTagMap<K, V> extends Map<K, V> {
      #tag: unknown;
      constructor(tag: unknown, entries?: readonly (readonly [K, V])[] | null) {
        super(entries);
        this.#tag = tag;
      }
      override get [Symbol.toStringTag](): string {
        reads += 1;
        return this.#tag as string;
      }
    }

    class AnyTagSet<T> extends Set<T> {
      #tag: unknown;
      constructor(tag: unknown, values?: readonly T[] | null) {
        super(values);
        this.#tag = tag;
      }
      override get [Symbol.toStringTag](): string {
        reads += 1;
        return this.#tag as string;
      }
    }

    class OracleTagArray<T> extends Array<T> {}
    class OracleTagMap<K, V> extends Map<K, V> {}
    class OracleTagSet<T> extends Set<T> {}

    const specs: readonly {
      readonly createObserved: (tag: unknown) => object;
      readonly createOracle: (tag: unknown) => object;
    }[] = [
      {
        createObserved: (tag) => new AnyTagArray(tag, 1, 2),
        createOracle: (tag) => {
          const obj = new OracleTagArray(1, 2);
          Object.defineProperty(obj, Symbol.toStringTag, {
            configurable: true,
            enumerable: false,
            value: tag,
            writable: true,
          });
          return obj;
        },
      },
      {
        createObserved: (tag) => new AnyTagMap(tag, [["k", 1]]),
        createOracle: (tag) => {
          const obj = new OracleTagMap([["k", 1]]);
          Object.defineProperty(obj, Symbol.toStringTag, {
            configurable: true,
            enumerable: false,
            value: tag,
            writable: true,
          });
          return obj;
        },
      },
      {
        createObserved: (tag) => new AnyTagSet(tag, [1]),
        createOracle: (tag) => {
          const obj = new OracleTagSet([1]);
          Object.defineProperty(obj, Symbol.toStringTag, {
            configurable: true,
            enumerable: false,
            value: tag,
            writable: true,
          });
          return obj;
        },
      },
    ];

    const pairs: readonly (readonly [unknown, unknown])[] = [
      [123, 456],
      [123, 123],
      [false, 0],
      [null, undefined],
    ];

    for (const { createObserved, createOracle } of specs) {
      for (const [tagA, tagB] of pairs) {
        const nativeEqual = isDeepStrictEqual(createOracle(tagA), createOracle(tagB));
        reads = 0;
        const actual = createObserved(tagA);
        const expected = createObserved(tagB);
        const expectedSnapshot = assertSyncWantValue(expected) as object;
        expect(reads).toBe(1);

        // Verify exact non-string tag value is preserved as a non-enumerable data property on the snapshot.
        const tagDesc = Object.getOwnPropertyDescriptor(expectedSnapshot, Symbol.toStringTag);
        expect(tagDesc).toBeDefined();
        expect("value" in tagDesc!).toBe(true);
        expect(tagDesc!.enumerable).toBe(false);
        expect(Object.is(tagDesc!.value, tagB)).toBe(true);

        if (nativeEqual) {
          assertEvidenceEqual(actual, expectedSnapshot);
        } else {
          expect(() => assertEvidenceEqual(actual, expectedSnapshot)).toThrow(/Evidence mismatch/);
        }
        expect(reads).toBe(2);
      }

      // Inherited Symbol.toStringTag getter returning a thenable must be rejected with SyncOnlyError.
      const pending = new Promise<never>(() => {});
      expect(() => assertSyncWantValue(createObserved(pending))).toThrow(SyncOnlyError);

      // Shared vs distinct ordinary object references as non-string Symbol.toStringTag:
      // native strict tag comparison uses reference identity (Node 24) while eager snapshots
      // must not retain mutable references to the original tag object.
      const shared: Record<string, unknown> = { x: 1 };
      const distinctA = { x: 1 };
      const distinctB = { x: 1 };

      // Shared object reference: oracle parity + identical inert snapshot tag token + 1+1=2 reads.
      const sharedNativeEqual = isDeepStrictEqual(createOracle(shared), createOracle(shared));
      reads = 0;
      const sharedActual = createObserved(shared);
      const sharedExpected = createObserved(shared);
      const sharedExpectedSnap = assertSyncWantValue(sharedExpected) as object;
      expect(reads).toBe(1);
      if (sharedNativeEqual) {
        assertEvidenceEqual(sharedActual, sharedExpectedSnap);
      } else {
        expect(() => assertEvidenceEqual(sharedActual, sharedExpectedSnap)).toThrow(/Evidence mismatch/);
      }
      expect(reads).toBe(2);

      const sharedActualSnap = assertSyncWantValue(sharedActual) as object;
      const sharedActualTagDesc = Object.getOwnPropertyDescriptor(sharedActualSnap, Symbol.toStringTag);
      const sharedExpectedTagDesc = Object.getOwnPropertyDescriptor(sharedExpectedSnap, Symbol.toStringTag);
      expect(sharedActualTagDesc).toBeDefined();
      expect(sharedExpectedTagDesc).toBeDefined();
      expect(sharedActualTagDesc!.enumerable).toBe(false);
      expect(sharedExpectedTagDesc!.enumerable).toBe(false);
      expect(Object.is(sharedActualTagDesc!.value, sharedExpectedTagDesc!.value)).toBe(true);
      expect(sharedExpectedTagDesc!.value).not.toBe(shared);

      // Eager snapshot immutability: mutating the shared tag object (including adding a `then` method)
      // after assertSyncWantValue must not corrupt or turn the already-captured snapshot into a thenable.
      shared.x = 2;
      shared.then = () => {};
      expect(() => assertSyncWantValue(sharedExpectedSnap)).not.toThrow();
      expect(() => assertEvidenceEqual(createObserved("DifferentStringTag"), sharedExpectedSnap)).toThrow(
        /Evidence mismatch/
      );

      // Distinct same-shape object references: oracle parity + distinct inert snapshot tag tokens + 1+1=2 reads.
      const distinctNativeEqual = isDeepStrictEqual(createOracle(distinctA), createOracle(distinctB));
      reads = 0;
      const distinctActual = createObserved(distinctA);
      const distinctExpected = createObserved(distinctB);
      const distinctExpectedSnap = assertSyncWantValue(distinctExpected) as object;
      expect(reads).toBe(1);
      if (distinctNativeEqual) {
        assertEvidenceEqual(distinctActual, distinctExpectedSnap);
      } else {
        expect(() => assertEvidenceEqual(distinctActual, distinctExpectedSnap)).toThrow(/Evidence mismatch/);
      }
      expect(reads).toBe(2);

      const distinctActualSnap = assertSyncWantValue(distinctActual) as object;
      const distinctActualTagDesc = Object.getOwnPropertyDescriptor(distinctActualSnap, Symbol.toStringTag);
      const distinctExpectedTagDesc = Object.getOwnPropertyDescriptor(distinctExpectedSnap, Symbol.toStringTag);
      expect(distinctActualTagDesc).toBeDefined();
      expect(distinctExpectedTagDesc).toBeDefined();
      expect(Object.is(distinctActualTagDesc!.value, distinctExpectedTagDesc!.value)).toBe(false);
    }

    // Own non-enumerable object Symbol.toStringTag (data descriptor and getter) preserves shared vs distinct identity.
    const ownShared: Record<string, unknown> = { x: 1 };
    const ownA = [1, 2];
    const ownB = [1, 2];
    const ownC = [1, 2];
    Object.defineProperty(ownA, Symbol.toStringTag, { configurable: true, enumerable: false, value: ownShared });
    Object.defineProperty(ownB, Symbol.toStringTag, {
      configurable: true,
      enumerable: false,
      get: () => ownShared,
    });
    Object.defineProperty(ownC, Symbol.toStringTag, { configurable: true, enumerable: false, value: { x: 1 } });
    const ownSnapA = assertSyncWantValue(ownA) as object;
    const ownSnapB = assertSyncWantValue(ownB) as object;
    const ownSnapC = assertSyncWantValue(ownC) as object;
    expect(
      Object.is(
        Object.getOwnPropertyDescriptor(ownSnapA, Symbol.toStringTag)?.value,
        Object.getOwnPropertyDescriptor(ownSnapB, Symbol.toStringTag)?.value
      )
    ).toBe(true);
    expect(
      Object.is(
        Object.getOwnPropertyDescriptor(ownSnapA, Symbol.toStringTag)?.value,
        Object.getOwnPropertyDescriptor(ownSnapC, Symbol.toStringTag)?.value
      )
    ).toBe(false);
    expect(Object.getOwnPropertyDescriptor(ownSnapA, Symbol.toStringTag)?.value).not.toBe(ownShared);
    ownShared.then = () => {};
    expect(() => assertSyncWantValue(ownSnapB)).not.toThrow();
  });

  it("reads own non-enumerable dense Array index accessors once and skips sparse/non-index hidden getters", () => {
    let diffReads = 0;
    const actualDiff = [9];
    const expectedDiff = [9];
    Object.defineProperty(actualDiff, "0", {
      configurable: true,
      enumerable: false,
      get() {
        diffReads += 1;
        return 1;
      },
    });
    Object.defineProperty(expectedDiff, "0", {
      configurable: true,
      enumerable: false,
      get() {
        diffReads += 1;
        return 2;
      },
    });
    attachThrowingNonEnumerableGetters(actualDiff);
    attachThrowingNonEnumerableGetters(expectedDiff);

    const expectedSnapshot = assertSyncWantValue({ items: expectedDiff });
    expect(diffReads).toBe(1);
    expect(() => assertEvidenceEqual({ items: actualDiff }, expectedSnapshot)).toThrow(/Evidence mismatch/);
    expect(diffReads).toBe(2);

    let sameReads = 0;
    const actualSame = [9];
    const expectedSame = [9];
    Object.defineProperty(actualSame, "0", {
      configurable: true,
      enumerable: false,
      get() {
        sameReads += 1;
        return 1;
      },
    });
    Object.defineProperty(expectedSame, "0", {
      configurable: true,
      enumerable: false,
      get() {
        sameReads += 1;
        return 1;
      },
    });
    const sameSnapshot = assertSyncWantValue({ items: expectedSame });
    expect(sameReads).toBe(1);
    assertEvidenceEqual({ items: actualSame }, sameSnapshot);
    expect(sameReads).toBe(2);

    // Native parity: non-enumerable dense index 0 matches plain [1] and rejects [2].
    let plainReads = 0;
    const hiddenZero = [9];
    Object.defineProperty(hiddenZero, "0", {
      configurable: true,
      enumerable: false,
      get() {
        plainReads += 1;
        return 1;
      },
    });
    assertEvidenceEqual({ items: hiddenZero }, { items: [1] });
    expect(plainReads).toBe(1);
    expect(() => assertEvidenceEqual({ items: hiddenZero }, { items: [2] })).toThrow(/Evidence mismatch/);
    expect(plainReads).toBe(2);

    // Native parity: non-enumerable index getter after a sparse hole is not read by isDeepStrictEqual.
    const sparseA = new Array<number>(2);
    const sparseB = new Array<number>(2);
    Object.defineProperty(sparseA, "1", {
      configurable: true,
      enumerable: false,
      get() {
        throw new Error("sparse post-hole non-enumerable index getter must not be invoked");
      },
    });
    Object.defineProperty(sparseB, "1", {
      configurable: true,
      enumerable: false,
      get() {
        throw new Error("sparse post-hole non-enumerable index getter must not be invoked");
      },
    });
    assertEvidenceEqual({ items: sparseA }, { items: sparseB });
  });

  it("rejects thenables returned from observed non-enumerable tag or dense array index getters", () => {
    const pending = new Promise<never>(() => {});
    const tagged = [1];
    Object.defineProperty(tagged, Symbol.toStringTag, {
      configurable: true,
      enumerable: false,
      get() {
        return pending;
      },
    });
    expect(() => assertSyncWantValue(tagged)).toThrow(SyncOnlyError);

    const indexed = [9];
    Object.defineProperty(indexed, "0", {
      configurable: true,
      enumerable: false,
      get() {
        return pending;
      },
    });
    expect(() => assertSyncWantValue({ items: indexed })).toThrow(SyncOnlyError);
  });
});
