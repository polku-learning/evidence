import { describe, expect, it } from "vitest";
import { SyncOnlyError, assertEvidenceEqual } from "../src/compare.js";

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
