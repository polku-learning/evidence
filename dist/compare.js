import { inspect, isDeepStrictEqual } from "node:util";
import * as fc from "fast-check";
const MISSING_RUN_EVIDENCE = "run did not return evidence. Return a concrete value on every path; on early failure, return the failure object itself.";
const MISSING_WANT_EVIDENCE = "want did not return evidence. Return a concrete expected value on every path.";
export class SyncOnlyError extends TypeError {
}
const getThenMethod = (v) => {
    if ((typeof v !== "object" && typeof v !== "function") || v === null || !("then" in v)) {
        return undefined;
    }
    const then = v.then;
    return typeof then === "function" ? then : undefined;
};
export const isPromiseLike = (v) => getThenMethod(v) !== undefined;
const suppressRejectionWithThen = (value, then) => {
    try {
        Reflect.apply(then, value, [undefined, () => { }]);
    }
    catch {
        // Ignore custom thenables whose `then` method throws.
    }
};
export const suppressRejection = (value) => {
    try {
        value.then(undefined, () => { });
    }
    catch {
        // Ignore custom thenables whose `then` getter or method throws.
    }
};
const isPlainObject = (v) => {
    if (typeof v !== "object" || v === null)
        return false;
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
};
const hasObservedElement = (arr) => {
    for (const key of Object.keys(arr)) {
        const idx = Number(key);
        if (Number.isInteger(idx) && idx >= 0 && idx < arr.length && idx < 0xffffffff && String(idx) === key) {
            return true;
        }
    }
    return false;
};
const assertValidEvidenceShape = (v, phase) => {
    const msg = phase === "run" ? MISSING_RUN_EVIDENCE : MISSING_WANT_EVIDENCE;
    if (v === undefined ||
        v === null ||
        typeof v === "boolean" ||
        typeof v === "symbol" ||
        typeof v === "function" ||
        (Array.isArray(v) && (v.length === 0 || !hasObservedElement(v))) ||
        (isPlainObject(v) && Object.keys(v).length === 0)) {
        throw new Error(msg);
    }
};
export const assertValidEvidence = (v, phase) => {
    const then = getThenMethod(v);
    if (then !== undefined) {
        suppressRejectionWithThen(v, then);
        throw new SyncOnlyError(phase === "want" ? "want() must be synchronous" : "run() must be synchronous");
    }
    assertValidEvidenceShape(v, phase);
};
const show = (v) => inspect(v, { compact: false, depth: null, sorted: true });
const inline = (v) => inspect(v, { compact: true, depth: 3, sorted: true });
const schedulerIds = new WeakMap();
let nextSchedulerId = 0;
const isScheduler = (v) => typeof v === "object" &&
    v !== null &&
    fc.hasCloneMethod(v) &&
    typeof v.schedule === "function" &&
    typeof v.waitAll === "function" &&
    typeof v.report === "function";
const isCommandsIterable = (v) => typeof v === "object" &&
    v !== null &&
    fc.hasCloneMethod(v) &&
    Array.isArray(v.commands) &&
    typeof v.metadataForReplay === "function" &&
    typeof v[Symbol.iterator] === "function";
const cloneBoxedPrimitive = (value) => {
    if (value instanceof Number) {
        try {
            return { baseProto: Number.prototype, copy: new Number(Number.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (value instanceof String) {
        try {
            return { baseProto: String.prototype, copy: new String(String.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (value instanceof Boolean) {
        try {
            return { baseProto: Boolean.prototype, copy: new Boolean(Boolean.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (typeof Symbol === "function" && value instanceof Symbol) {
        try {
            return { baseProto: Symbol.prototype, copy: Object(Symbol.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (typeof BigInt === "function" && value instanceof BigInt) {
        try {
            return { baseProto: BigInt.prototype, copy: Object(BigInt.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    return undefined;
};
const ARRAY_SKIP_KEYS = new Set(["length"]);
const REGEXP_SKIP_KEYS = new Set(["lastIndex"]);
const restorePrototype = (source, target, baseProto) => {
    const proto = Object.getPrototypeOf(source);
    if (proto !== baseProto) {
        Object.setPrototypeOf(target, proto);
    }
};
const copyOwnProperties = (source, target, transform, skip) => {
    for (const key of Reflect.ownKeys(source)) {
        if (skip?.has(key))
            continue;
        const existing = Object.getOwnPropertyDescriptor(target, key);
        if (existing && !existing.configurable)
            continue;
        const desc = Object.getOwnPropertyDescriptor(source, key);
        if (!desc)
            continue;
        if ("value" in desc) {
            Object.defineProperty(target, key, {
                ...desc,
                value: transform(desc.value),
            });
        }
        else {
            Object.defineProperty(target, key, desc);
        }
    }
};
const getSchedulerId = (scheduler) => {
    let id = schedulerIds.get(scheduler);
    if (id === undefined) {
        id = nextSchedulerId += 1;
        schedulerIds.set(scheduler, id);
    }
    return id;
};
const createSchedulerSentinel = (scheduler) => {
    const label = `Scheduler#${getSchedulerId(scheduler)}`;
    return {
        [inspect.custom]: () => label,
    };
};
const forEachObjectChild = (obj, visit) => {
    if (obj instanceof Map) {
        for (const [k, val] of obj.entries()) {
            if (typeof k === "object" && k !== null)
                visit(k);
            if (typeof val === "object" && val !== null)
                visit(val);
        }
    }
    else if (obj instanceof Set) {
        for (const item of obj.values()) {
            if (typeof item === "object" && item !== null)
                visit(item);
        }
    }
    for (const key of Reflect.ownKeys(obj)) {
        const desc = Object.getOwnPropertyDescriptor(obj, key);
        if (desc && "value" in desc && typeof desc.value === "object" && desc.value !== null) {
            visit(desc.value);
        }
    }
};
const hasNestedScheduler = (root) => {
    const seen = new Set([root]);
    const stack = [root];
    while (stack.length > 0) {
        const current = stack.pop();
        if (!current)
            continue;
        let found = false;
        forEachObjectChild(current, (child) => {
            if (found)
                return;
            if (isScheduler(child)) {
                found = true;
                return;
            }
            if (!seen.has(child)) {
                seen.add(child);
                stack.push(child);
            }
        });
        if (found)
            return true;
    }
    return false;
};
const collectSchedulerAncestors = (root) => {
    const parents = new Map();
    const seen = new Set([root]);
    const stack = [root];
    const schedulers = [];
    while (stack.length > 0) {
        const current = stack.pop();
        if (!current)
            continue;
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
    const ancestors = new Set();
    const queue = [...schedulers];
    while (queue.length > 0) {
        const node = queue.pop();
        if (!node)
            continue;
        const nodeParents = parents.get(node);
        if (!nodeParents)
            continue;
        for (const parent of nodeParents) {
            if (!ancestors.has(parent)) {
                ancestors.add(parent);
                queue.push(parent);
            }
        }
    }
    return ancestors;
};
const shadowValue = (value, ancestors, seen) => {
    if (value === null || typeof value !== "object")
        return value;
    const cached = seen.get(value);
    if (cached !== undefined)
        return cached;
    if (isScheduler(value)) {
        const sentinel = createSchedulerSentinel(value);
        seen.set(value, sentinel);
        return sentinel;
    }
    if (!ancestors.has(value))
        return value;
    const transform = (v) => shadowValue(v, ancestors, seen);
    if (Array.isArray(value)) {
        const shadow = new Array(value.length);
        restorePrototype(value, shadow, Array.prototype);
        seen.set(value, shadow);
        copyOwnProperties(value, shadow, transform, ARRAY_SKIP_KEYS);
        return shadow;
    }
    if (value instanceof Map) {
        const shadow = new Map();
        restorePrototype(value, shadow, Map.prototype);
        seen.set(value, shadow);
        for (const [k, v] of value.entries()) {
            shadow.set(transform(k), transform(v));
        }
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (value instanceof Set) {
        const shadow = new Set();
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
        Object.setPrototypeOf(shadow, Object.getPrototypeOf(value));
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
        const shadow = new WeakMap();
        restorePrototype(value, shadow, WeakMap.prototype);
        seen.set(value, shadow);
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (value instanceof WeakSet) {
        const shadow = new WeakSet();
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
    const shadow = Object.create(Object.getPrototypeOf(value));
    seen.set(value, shadow);
    copyOwnProperties(value, shadow, transform);
    return shadow;
};
export const stableKey = (v) => {
    if (isScheduler(v)) {
        return `Scheduler#${getSchedulerId(v)}`;
    }
    const target = typeof v === "object" && v !== null && hasNestedScheduler(v)
        ? shadowValue(v, collectSchedulerAncestors(v), new WeakMap())
        : v;
    return inspect(target, { compact: true, depth: null, maxArrayLength: Infinity, maxStringLength: Infinity, sorted: true });
};
const enterPair = (seen, actual, expected) => {
    let expectedSet = seen.get(actual);
    if (expectedSet?.has(expected))
        return undefined;
    if (!expectedSet) {
        expectedSet = new WeakSet();
        seen.set(actual, expectedSet);
    }
    expectedSet.add(expected);
    return expectedSet;
};
const collectDiffs = (actual, expected, path, out, seen = new WeakMap()) => {
    if (Object.is(actual, expected))
        return;
    if (Array.isArray(actual) && Array.isArray(expected)) {
        const active = enterPair(seen, actual, expected);
        if (!active) {
            if (!isDeepStrictEqual(actual, expected))
                out.push(`  ${path}: [Circular]`);
            return;
        }
        try {
            const n = Math.max(actual.length, expected.length);
            for (let i = 0; i < n; i += 1) {
                if (i >= actual.length)
                    out.push(`  ${path}[${i}]: missing (expected ${inline(expected[i])})`);
                else if (i >= expected.length)
                    out.push(`  ${path}[${i}]: extra ${inline(actual[i])}`);
                else
                    collectDiffs(actual[i], expected[i], `${path}[${i}]`, out, seen);
            }
        }
        finally {
            active.delete(expected);
        }
        return;
    }
    if (isPlainObject(actual) && isPlainObject(expected)) {
        const active = enterPair(seen, actual, expected);
        if (!active) {
            if (!isDeepStrictEqual(actual, expected))
                out.push(`  ${path}: [Circular]`);
            return;
        }
        try {
            for (const k of [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort()) {
                const next = path === "$" ? `.${k}` : `${path}.${k}`;
                if (!Object.hasOwn(actual, k))
                    out.push(`  ${next}: missing (expected ${inline(expected[k])})`);
                else if (!Object.hasOwn(expected, k))
                    out.push(`  ${next}: extra ${inline(actual[k])}`);
                else
                    collectDiffs(actual[k], expected[k], next, out, seen);
            }
        }
        finally {
            active.delete(expected);
        }
        return;
    }
    if (isDeepStrictEqual(actual, expected))
        return;
    out.push(`  ${path}: expected ${inline(expected)}, received ${inline(actual)}`);
};
export const assertEvidenceEqual = (actual, expected, input) => {
    const expectedThen = getThenMethod(expected);
    if (expectedThen !== undefined)
        suppressRejectionWithThen(expected, expectedThen);
    assertValidEvidence(actual, "run");
    if (expectedThen !== undefined) {
        throw new SyncOnlyError("want() must be synchronous");
    }
    assertValidEvidenceShape(expected, "want");
    if (isDeepStrictEqual(actual, expected))
        return;
    const diffs = [];
    collectDiffs(actual, expected, "$", diffs);
    if (diffs.length === 0) {
        diffs.push(`  $: expected ${inline(expected)}, received ${inline(actual)}`);
    }
    const lines = ["Evidence mismatch:"];
    if (input !== undefined)
        lines.push(`Input: ${inline(input)}`);
    lines.push("Diff:", ...diffs, "Expected:", show(expected), "Received:", show(actual));
    const err = new Error(lines.join("\n"));
    err.actual = actual;
    err.expected = expected;
    err.showDiff = true;
    throw err;
};
const cloneValue = (value, seen, preserveReplayables = false) => {
    if (value === null || typeof value !== "object")
        return value;
    if (seen.has(value))
        return seen.get(value);
    if (preserveReplayables && (isScheduler(value) || isCommandsIterable(value))) {
        seen.set(value, value);
        return value;
    }
    if (fc.hasCloneMethod(value) && !Array.isArray(value) && !isPlainObject(value)) {
        const copy = value[fc.cloneMethod]();
        seen.set(value, copy);
        return copy;
    }
    if (value instanceof WeakMap || value instanceof WeakSet) {
        return value;
    }
    const cloneChild = (v) => cloneValue(v, seen, preserveReplayables);
    if (Array.isArray(value)) {
        const copy = new Array(value.length);
        restorePrototype(value, copy, Array.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild, ARRAY_SKIP_KEYS);
        return copy;
    }
    if (value instanceof Date) {
        const copy = new Date(value.getTime());
        restorePrototype(value, copy, Date.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    if (value instanceof RegExp) {
        const copy = new RegExp(value.source, value.flags);
        copy.lastIndex = value.lastIndex;
        restorePrototype(value, copy, RegExp.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild, REGEXP_SKIP_KEYS);
        return copy;
    }
    if (value instanceof Map) {
        const copy = new Map();
        restorePrototype(value, copy, Map.prototype);
        seen.set(value, copy);
        for (const [k, v] of value.entries()) {
            copy.set(cloneValue(k, seen, preserveReplayables), cloneValue(v, seen, preserveReplayables));
        }
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    if (value instanceof Set) {
        const copy = new Set();
        restorePrototype(value, copy, Set.prototype);
        seen.set(value, copy);
        for (const v of value.values()) {
            copy.add(cloneValue(v, seen, preserveReplayables));
        }
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    if (value instanceof ArrayBuffer || (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer)) {
        // ArrayBuffer.slice invokes subclass species constructors. Copy native bytes into the base brand instead.
        const length = new Uint8Array(value).byteLength;
        const copy = value instanceof ArrayBuffer ? new ArrayBuffer(length) : new SharedArrayBuffer(length);
        new Uint8Array(copy).set(new Uint8Array(value, 0, length));
        restorePrototype(value, copy, Object.getPrototypeOf(copy));
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    if (ArrayBuffer.isView(value)) {
        const dataView = value instanceof DataView;
        const viewPrototype = dataView ? DataView.prototype : Object.getPrototypeOf(Uint8Array.prototype);
        // Read native storage slots even if a subclass exposes different public getters.
        const intrinsic = (key) => Object.getOwnPropertyDescriptor(viewPrototype, key).get.call(value);
        const bufferCopy = cloneValue(intrinsic("buffer"), seen, preserveReplayables);
        // The backing buffer's own properties may have already cloned this view through a cycle.
        if (seen.has(value))
            return seen.get(value);
        const byteOffset = intrinsic("byteOffset");
        if (dataView) {
            const copy = new DataView(bufferCopy, byteOffset, intrinsic("byteLength"));
            restorePrototype(value, copy, DataView.prototype);
            seen.set(value, copy);
            copyOwnProperties(value, copy, cloneChild);
            return copy;
        }
        // Use the intrinsic typed-array brand, not a subclass constructor that may take unrelated arguments.
        const tag = intrinsic(Symbol.toStringTag);
        const nativeConstructor = typeof tag === "string" ? Reflect.get(globalThis, tag) : undefined;
        if (typeof nativeConstructor !== "function")
            throw new TypeError("Cannot clone typed array without its native constructor");
        const TypedArray = nativeConstructor;
        const copy = new TypedArray(bufferCopy, byteOffset, intrinsic("length"));
        restorePrototype(value, copy, Object.getPrototypeOf(copy));
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    if (value instanceof Error) {
        const copy = new Error(value.message);
        Object.setPrototypeOf(copy, Object.getPrototypeOf(value));
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    if (value instanceof URL) {
        const copy = new URL(value.href);
        restorePrototype(value, copy, URL.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    if (value instanceof URLSearchParams) {
        const copy = new URLSearchParams(value);
        restorePrototype(value, copy, URLSearchParams.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        return copy;
    }
    const boxed = cloneBoxedPrimitive(value);
    if (boxed) {
        restorePrototype(value, boxed.copy, boxed.baseProto);
        seen.set(value, boxed.copy);
        copyOwnProperties(value, boxed.copy, cloneChild);
        return boxed.copy;
    }
    const copy = Object.create(Object.getPrototypeOf(value));
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    return copy;
};
export const deepClone = (value) => cloneValue(value, new WeakMap());
export const prepareCase = (input, want, source) => {
    const sample = cloneValue(input, new WeakMap(), source === "arb");
    const expectedInput = deepClone(input);
    return {
        sample,
        check: (actual) => assertEvidenceEqual(actual, want(expectedInput), input),
    };
};
