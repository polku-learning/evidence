import { inspect, isDeepStrictEqual } from "node:util";
import * as fc from "fast-check";

const MISSING_RUN_EVIDENCE =
  "run did not return evidence. Return a concrete value on every path; on early failure, return the failure object itself.";
const MISSING_WANT_EVIDENCE =
  "want did not return evidence. Return a concrete expected value on every path.";

export class SyncOnlyError extends TypeError {}

const getThenMethod = (v: unknown): ((...args: unknown[]) => unknown) | undefined => {
  if ((typeof v !== "object" && typeof v !== "function") || v === null || !("then" in v)) {
    return undefined;
  }
  const then = (v as { then?: unknown }).then;
  return typeof then === "function" ? (then as (...args: unknown[]) => unknown) : undefined;
};

export const isPromiseLike = (v: unknown): v is PromiseLike<unknown> =>
  getThenMethod(v) !== undefined;

const suppressRejectionWithThen = (
  value: unknown,
  then: (...args: unknown[]) => unknown
): void => {
  try {
    Reflect.apply(then, value, [undefined, () => {}]);
  } catch {
    // Ignore custom thenables whose `then` method throws.
  }
};

export const suppressRejection = (value: PromiseLike<unknown>): void => {
  try {
    value.then(undefined, () => {});
  } catch {
    // Ignore custom thenables whose `then` getter or method throws.
  }
};

const isPlainObject = (v: unknown): v is Record<string, unknown> => {
  if (typeof v !== "object" || v === null) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};

const hasObservedElement = (arr: readonly unknown[]): boolean => {
  for (const key of Object.keys(arr)) {
    const idx = Number(key);
    if (Number.isInteger(idx) && idx >= 0 && idx < arr.length && idx < 0xffffffff && String(idx) === key) {
      return true;
    }
  }
  return false;
};

const assertValidEvidenceShape = (v: unknown, phase: "run" | "want"): void => {
  const msg = phase === "run" ? MISSING_RUN_EVIDENCE : MISSING_WANT_EVIDENCE;
  if (
    v === undefined ||
    v === null ||
    typeof v === "boolean" ||
    typeof v === "symbol" ||
    typeof v === "function" ||
    (Array.isArray(v) && (v.length === 0 || !hasObservedElement(v))) ||
    (isPlainObject(v) && Object.keys(v).length === 0)
  ) {
    throw new Error(msg);
  }
};

export const assertValidEvidence = (v: unknown, phase: "run" | "want"): void => {
  const then = getThenMethod(v);
  if (then !== undefined) {
    suppressRejectionWithThen(v, then);
    throw new SyncOnlyError(
      phase === "want" ? "want() must be synchronous" : "run() must be synchronous"
    );
  }
  assertValidEvidenceShape(v, phase);
};

const show = (v: unknown): string => inspect(v, { compact: false, depth: null, sorted: true });
const inline = (v: unknown): string => inspect(v, { compact: true, depth: 3, sorted: true });
const schedulerIds = new WeakMap<object, number>();
let nextSchedulerId = 0;

interface SchedulerLike {
  [fc.cloneMethod]: () => unknown;
  report: (...args: never[]) => unknown;
  schedule: (...args: never[]) => unknown;
  waitAll: (...args: never[]) => unknown;
}

const isScheduler = (v: unknown): v is SchedulerLike =>
  typeof v === "object" &&
  v !== null &&
  fc.hasCloneMethod(v) &&
  typeof (v as { schedule?: unknown }).schedule === "function" &&
  typeof (v as { waitAll?: unknown }).waitAll === "function" &&
  typeof (v as { report?: unknown }).report === "function";

const isCommandsIterable = (v: unknown): boolean =>
  typeof v === "object" &&
  v !== null &&
  fc.hasCloneMethod(v) &&
  Array.isArray((v as { commands?: unknown }).commands) &&
  typeof (v as { metadataForReplay?: unknown }).metadataForReplay === "function" &&
  typeof (v as { [Symbol.iterator]?: unknown })[Symbol.iterator] === "function";

const cloneBoxedPrimitive = (value: object): { readonly baseProto: object; readonly copy: object } | undefined => {
  if (value instanceof Number) {
    try {
      return { baseProto: Number.prototype, copy: new Number(Number.prototype.valueOf.call(value)) };
    } catch {
      return undefined;
    }
  }
  if (value instanceof String) {
    try {
      return { baseProto: String.prototype, copy: new String(String.prototype.valueOf.call(value)) };
    } catch {
      return undefined;
    }
  }
  if (value instanceof Boolean) {
    try {
      return { baseProto: Boolean.prototype, copy: new Boolean(Boolean.prototype.valueOf.call(value)) };
    } catch {
      return undefined;
    }
  }
  if (typeof Symbol === "function" && value instanceof Symbol) {
    try {
      return { baseProto: Symbol.prototype, copy: Object(Symbol.prototype.valueOf.call(value)) as object };
    } catch {
      return undefined;
    }
  }
  if (typeof BigInt === "function" && value instanceof BigInt) {
    try {
      return { baseProto: BigInt.prototype, copy: Object(BigInt.prototype.valueOf.call(value)) as object };
    } catch {
      return undefined;
    }
  }
  return undefined;
};

const ARRAY_SKIP_KEYS = new Set<PropertyKey>(["length"]);
const REGEXP_SKIP_KEYS = new Set<PropertyKey>(["lastIndex"]);

const restorePrototype = (source: object, target: object, baseProto: object): void => {
  const proto: unknown = Object.getPrototypeOf(source);
  if (proto !== baseProto) {
    Object.setPrototypeOf(target, proto as object | null);
  }
};

const copyOwnProperties = (
  source: object,
  target: object,
  transform: (value: unknown) => unknown,
  skip?: ReadonlySet<PropertyKey>
): void => {
  for (const key of Reflect.ownKeys(source)) {
    if (skip?.has(key)) continue;
    const existing = Object.getOwnPropertyDescriptor(target, key);
    if (existing && !existing.configurable) continue;
    const desc = Object.getOwnPropertyDescriptor(source, key);
    if (!desc) continue;
    if ("value" in desc) {
      Object.defineProperty(target, key, {
        ...desc,
        value: transform(desc.value),
      });
    } else {
      Object.defineProperty(target, key, desc);
    }
  }
};

const getSchedulerId = (scheduler: object): number => {
  let id = schedulerIds.get(scheduler);
  if (id === undefined) {
    id = nextSchedulerId += 1;
    schedulerIds.set(scheduler, id);
  }
  return id;
};

const createSchedulerSentinel = (scheduler: object): object => {
  const label = `Scheduler#${getSchedulerId(scheduler)}`;
  return {
    [inspect.custom]: () => label,
  };
};

const forEachObjectChild = (obj: object, visit: (child: object) => void): void => {
  if (obj instanceof Map) {
    for (const [k, val] of obj.entries()) {
      if (typeof k === "object" && k !== null) visit(k);
      if (typeof val === "object" && val !== null) visit(val);
    }
  } else if (obj instanceof Set) {
    for (const item of obj.values()) {
      if (typeof item === "object" && item !== null) visit(item);
    }
  }
  for (const key of Reflect.ownKeys(obj)) {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (desc && "value" in desc && typeof desc.value === "object" && desc.value !== null) {
      visit(desc.value);
    }
  }
};

const hasNestedScheduler = (root: object): boolean => {
  const seen = new Set<object>([root]);
  const stack: object[] = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    let found = false;
    forEachObjectChild(current, (child) => {
      if (found) return;
      if (isScheduler(child)) {
        found = true;
        return;
      }
      if (!seen.has(child)) {
        seen.add(child);
        stack.push(child);
      }
    });
    if (found) return true;
  }
  return false;
};

const collectSchedulerAncestors = (root: object): Set<object> => {
  const parents = new Map<object, object[]>();
  const seen = new Set<object>([root]);
  const stack: object[] = [root];
  const schedulers: object[] = [];

  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) continue;
    forEachObjectChild(current, (child) => {
      let list = parents.get(child);
      if (!list) {
        list = [];
        parents.set(child, list);
      }
      list.push(current);
      if (isScheduler(child)) {
        if (!seen.has(child)) {
          seen.add(child);
          schedulers.push(child);
        }
        return;
      }
      if (!seen.has(child)) {
        seen.add(child);
        stack.push(child);
      }
    });
  }

  const ancestors = new Set<object>();
  const queue: object[] = [...schedulers];
  while (queue.length > 0) {
    const node = queue.pop();
    if (!node) continue;
    const nodeParents = parents.get(node);
    if (!nodeParents) continue;
    for (const parent of nodeParents) {
      if (!ancestors.has(parent)) {
        ancestors.add(parent);
        queue.push(parent);
      }
    }
  }
  return ancestors;
};

const shadowValue = (
  value: unknown,
  ancestors: ReadonlySet<object>,
  seen: WeakMap<object, object>
): unknown => {
  if (value === null || typeof value !== "object") return value;
  const cached = seen.get(value);
  if (cached !== undefined) return cached;

  if (isScheduler(value)) {
    const sentinel = createSchedulerSentinel(value);
    seen.set(value, sentinel);
    return sentinel;
  }

  if (!ancestors.has(value)) return value;

  const transform = (v: unknown): unknown => shadowValue(v, ancestors, seen);

  if (Array.isArray(value)) {
    const shadow: unknown[] = new Array(value.length);
    restorePrototype(value, shadow, Array.prototype);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform, ARRAY_SKIP_KEYS);
    return shadow;
  }

  if (value instanceof Map) {
    const shadow = new Map<unknown, unknown>();
    restorePrototype(value, shadow, Map.prototype);
    seen.set(value, shadow);
    for (const [k, v] of value.entries()) {
      shadow.set(transform(k), transform(v));
    }
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  if (value instanceof Set) {
    const shadow = new Set<unknown>();
    restorePrototype(value, shadow, Set.prototype);
    seen.set(value, shadow);
    for (const item of value.values()) {
      shadow.add(transform(item));
    }
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  if (value instanceof Date) {
    const shadow = new Date(value.getTime());
    restorePrototype(value, shadow, Date.prototype);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  if (value instanceof RegExp) {
    const shadow = new RegExp(value.source, value.flags);
    shadow.lastIndex = value.lastIndex;
    restorePrototype(value, shadow, RegExp.prototype);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform, REGEXP_SKIP_KEYS);
    return shadow;
  }

  if (value instanceof Error) {
    const shadow = new Error(value.message);
    Object.setPrototypeOf(shadow, Object.getPrototypeOf(value) as object | null);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  if (value instanceof URL) {
    const shadow = new URL(value.href);
    restorePrototype(value, shadow, URL.prototype);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  if (value instanceof URLSearchParams) {
    const shadow = new URLSearchParams(value);
    restorePrototype(value, shadow, URLSearchParams.prototype);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  if (value instanceof WeakMap) {
    const shadow = new WeakMap<object, unknown>();
    restorePrototype(value, shadow, WeakMap.prototype);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  if (value instanceof WeakSet) {
    const shadow = new WeakSet<object>();
    restorePrototype(value, shadow, WeakSet.prototype);
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform);
    return shadow;
  }

  const boxed = cloneBoxedPrimitive(value);
  if (boxed) {
    restorePrototype(value, boxed.copy, boxed.baseProto);
    seen.set(value, boxed.copy);
    copyOwnProperties(value, boxed.copy, transform);
    return boxed.copy;
  }

  const shadow = Object.create(Object.getPrototypeOf(value) as object | null) as object;
  seen.set(value, shadow);
  copyOwnProperties(value, shadow, transform);
  return shadow;
};

export const stableKey = (v: unknown): string => {
  if (isScheduler(v)) {
    return `Scheduler#${getSchedulerId(v)}`;
  }
  const target =
    typeof v === "object" && v !== null && hasNestedScheduler(v)
      ? shadowValue(v, collectSchedulerAncestors(v), new WeakMap<object, object>())
      : v;
  return inspect(target, { compact: true, depth: null, maxArrayLength: Infinity, maxStringLength: Infinity, sorted: true });
};

const enterPair = (
  seen: WeakMap<object, WeakSet<object>>,
  actual: object,
  expected: object
): WeakSet<object> | undefined => {
  let expectedSet = seen.get(actual);
  if (expectedSet?.has(expected)) return undefined;
  if (!expectedSet) {
    expectedSet = new WeakSet<object>();
    seen.set(actual, expectedSet);
  }
  expectedSet.add(expected);
  return expectedSet;
};

const collectDiffs = (
  actual: unknown,
  expected: unknown,
  path: string,
  out: string[],
  seen: WeakMap<object, WeakSet<object>> = new WeakMap()
): void => {
  if (Object.is(actual, expected)) return;
  if (Array.isArray(actual) && Array.isArray(expected)) {
    const active = enterPair(seen, actual, expected);
    if (!active) {
      if (!isDeepStrictEqual(actual, expected)) out.push(`  ${path}: [Circular]`);
      return;
    }
    try {
      const n = Math.max(actual.length, expected.length);
      for (let i = 0; i < n; i += 1) {
        if (i >= actual.length) out.push(`  ${path}[${i}]: missing (expected ${inline(expected[i])})`);
        else if (i >= expected.length) out.push(`  ${path}[${i}]: extra ${inline(actual[i])}`);
        else collectDiffs(actual[i], expected[i], `${path}[${i}]`, out, seen);
      }
    } finally {
      active.delete(expected);
    }
    return;
  }
  if (isPlainObject(actual) && isPlainObject(expected)) {
    const active = enterPair(seen, actual, expected);
    if (!active) {
      if (!isDeepStrictEqual(actual, expected)) out.push(`  ${path}: [Circular]`);
      return;
    }
    try {
      for (const k of [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort()) {
        const next = path === "$" ? `.${k}` : `${path}.${k}`;
        if (!Object.hasOwn(actual, k)) out.push(`  ${next}: missing (expected ${inline(expected[k])})`);
        else if (!Object.hasOwn(expected, k)) out.push(`  ${next}: extra ${inline(actual[k])}`);
        else collectDiffs(actual[k], expected[k], next, out, seen);
      }
    } finally {
      active.delete(expected);
    }
    return;
  }
  if (isDeepStrictEqual(actual, expected)) return;
  out.push(`  ${path}: expected ${inline(expected)}, received ${inline(actual)}`);
};

export const assertEvidenceEqual = (actual: unknown, expected: unknown, input?: unknown): void => {
  const expectedThen = getThenMethod(expected);
  if (expectedThen !== undefined) suppressRejectionWithThen(expected, expectedThen);
  assertValidEvidence(actual, "run");
  if (expectedThen !== undefined) {
    throw new SyncOnlyError("want() must be synchronous");
  }
  assertValidEvidenceShape(expected, "want");
  if (isDeepStrictEqual(actual, expected)) return;
  const diffs: string[] = [];
  collectDiffs(actual, expected, "$", diffs);
  if (diffs.length === 0) {
    diffs.push(`  $: expected ${inline(expected)}, received ${inline(actual)}`);
  }
  const lines = ["Evidence mismatch:"];
  if (input !== undefined) lines.push(`Input: ${inline(input)}`);
  lines.push("Diff:", ...diffs, "Expected:", show(expected), "Received:", show(actual));
  const err = new Error(lines.join("\n")) as Error & { actual: unknown; expected: unknown; showDiff: boolean };
  err.actual = actual;
  err.expected = expected;
  err.showDiff = true;
  throw err;
};

const cloneValue = <T>(
  value: T,
  seen: WeakMap<object, unknown>,
  preserveReplayables = false
): T => {
  if (value === null || typeof value !== "object") return value;
  if (seen.has(value)) return seen.get(value) as T;

  if (preserveReplayables && (isScheduler(value) || isCommandsIterable(value))) {
    seen.set(value, value);
    return value;
  }

  if (fc.hasCloneMethod(value) && !Array.isArray(value) && !isPlainObject(value)) {
    const copy = value[fc.cloneMethod]();
    seen.set(value, copy);
    return copy as T;
  }

  if (value instanceof WeakMap || value instanceof WeakSet) {
    return value;
  }

  const cloneChild = (v: unknown): unknown => cloneValue(v, seen, preserveReplayables);

  if (Array.isArray(value)) {
    const copy: unknown[] = new Array(value.length);
    restorePrototype(value, copy, Array.prototype);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild, ARRAY_SKIP_KEYS);
    return copy as unknown as T;
  }

  if (value instanceof Date) {
    const copy = new Date(value.getTime());
    restorePrototype(value, copy, Date.prototype);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  if (value instanceof RegExp) {
    const copy = new RegExp(value.source, value.flags);
    copy.lastIndex = value.lastIndex;
    restorePrototype(value, copy, RegExp.prototype);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild, REGEXP_SKIP_KEYS);
    return copy as unknown as T;
  }

  if (value instanceof Map) {
    const copy = new Map<unknown, unknown>();
    restorePrototype(value, copy, Map.prototype);
    seen.set(value, copy);
    for (const [k, v] of value.entries()) {
      copy.set(cloneValue(k, seen, preserveReplayables), cloneValue(v, seen, preserveReplayables));
    }
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  if (value instanceof Set) {
    const copy = new Set<unknown>();
    restorePrototype(value, copy, Set.prototype);
    seen.set(value, copy);
    for (const v of value.values()) {
      copy.add(cloneValue(v, seen, preserveReplayables));
    }
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  if (value instanceof ArrayBuffer || (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer)) {
    // ArrayBuffer.slice invokes subclass species constructors. Copy native bytes into the base brand instead.
    const length = new Uint8Array(value).byteLength;
    const copy = value instanceof ArrayBuffer ? new ArrayBuffer(length) : new SharedArrayBuffer(length);
    new Uint8Array(copy).set(new Uint8Array(value, 0, length));
    restorePrototype(value, copy, Object.getPrototypeOf(copy) as object);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  if (ArrayBuffer.isView(value)) {
    const dataView = value instanceof DataView;
    const viewPrototype = dataView ? DataView.prototype : Object.getPrototypeOf(Uint8Array.prototype) as object;
    // Read native storage slots even if a subclass exposes different public getters.
    const intrinsic = <R>(key: PropertyKey): R =>
      Object.getOwnPropertyDescriptor(viewPrototype, key)!.get!.call(value) as R;
    const bufferCopy = cloneValue(intrinsic<ArrayBufferLike>("buffer"), seen, preserveReplayables);
    // The backing buffer's own properties may have already cloned this view through a cycle.
    if (seen.has(value)) return seen.get(value) as T;
    const byteOffset = intrinsic<number>("byteOffset");
    if (dataView) {
      const copy = new DataView(bufferCopy, byteOffset, intrinsic<number>("byteLength"));
      restorePrototype(value, copy, DataView.prototype);
      seen.set(value, copy);
      copyOwnProperties(value, copy, cloneChild);
      return copy as unknown as T;
    }
    // Use the intrinsic typed-array brand, not a subclass constructor that may take unrelated arguments.
    const tag = intrinsic<unknown>(Symbol.toStringTag);
    const nativeConstructor: unknown = typeof tag === "string" ? Reflect.get(globalThis, tag) : undefined;
    if (typeof nativeConstructor !== "function") throw new TypeError("Cannot clone typed array without its native constructor");
    const TypedArray = nativeConstructor as new (
      buffer: ArrayBufferLike,
      byteOffset: number,
      length: number
    ) => ArrayBufferView;
    const copy = new TypedArray(bufferCopy, byteOffset, intrinsic<number>("length"));
    restorePrototype(value, copy, Object.getPrototypeOf(copy) as object);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  if (value instanceof Error) {
    const copy = new Error(value.message);
    Object.setPrototypeOf(copy, Object.getPrototypeOf(value) as object | null);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  if (value instanceof URL) {
    const copy = new URL(value.href);
    restorePrototype(value, copy, URL.prototype);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  if (value instanceof URLSearchParams) {
    const copy = new URLSearchParams(value);
    restorePrototype(value, copy, URLSearchParams.prototype);
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    return copy as unknown as T;
  }

  const boxed = cloneBoxedPrimitive(value);
  if (boxed) {
    restorePrototype(value, boxed.copy, boxed.baseProto);
    seen.set(value, boxed.copy);
    copyOwnProperties(value, boxed.copy, cloneChild);
    return boxed.copy as T;
  }

  const copy = Object.create(Object.getPrototypeOf(value) as object | null) as object;
  seen.set(value, copy);
  copyOwnProperties(value, copy, cloneChild);
  return copy as T;
};

export const deepClone = <T>(value: T): T => cloneValue(value, new WeakMap<object, unknown>());

export const prepareCase = <X>(input: X, want: (value: X) => unknown, source: "cases" | "arb") => {
  const sample = cloneValue(input, new WeakMap<object, unknown>(), source === "arb");
  const expectedInput = deepClone(input);
  return {
    sample,
    check: (actual: unknown): void => assertEvidenceEqual(actual, want(expectedInput), input),
  };
};
