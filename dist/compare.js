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
const assertValidEvidenceShape = (v, phase) => {
    const msg = phase === "run" ? MISSING_RUN_EVIDENCE : MISSING_WANT_EVIDENCE;
    if (v === undefined ||
        v === null ||
        typeof v === "boolean" ||
        typeof v === "symbol" ||
        typeof v === "function" ||
        (Array.isArray(v) && v.length === 0) ||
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
export const stableKey = (v) => {
    if (isScheduler(v)) {
        let id = schedulerIds.get(v);
        if (id === undefined) {
            id = nextSchedulerId += 1;
            schedulerIds.set(v, id);
        }
        return `Scheduler#${id}`;
    }
    return inspect(v, { compact: true, depth: null, maxArrayLength: Infinity, maxStringLength: Infinity, sorted: true });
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
const ARRAY_SKIP_KEYS = new Set(["length"]);
const REGEXP_SKIP_KEYS = new Set(["lastIndex"]);
const restorePrototype = (source, target, baseProto) => {
    const proto = Object.getPrototypeOf(source);
    if (proto !== baseProto) {
        Object.setPrototypeOf(target, proto);
    }
};
const copyOwnProperties = (source, target, seen, skip) => {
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
                value: cloneValue(desc.value, seen),
            });
        }
        else {
            Object.defineProperty(target, key, desc);
        }
    }
};
const cloneValue = (value, seen) => {
    if (value === null || typeof value !== "object")
        return value;
    if (seen.has(value))
        return seen.get(value);
    if (fc.hasCloneMethod(value)) {
        const copy = value[fc.cloneMethod]();
        seen.set(value, copy);
        return copy;
    }
    if (value instanceof WeakMap || value instanceof WeakSet) {
        return value;
    }
    if (Array.isArray(value)) {
        const copy = new Array(value.length);
        restorePrototype(value, copy, Array.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen, ARRAY_SKIP_KEYS);
        return copy;
    }
    if (value instanceof Date) {
        const copy = new Date(value.getTime());
        restorePrototype(value, copy, Date.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (value instanceof RegExp) {
        const copy = new RegExp(value.source, value.flags);
        copy.lastIndex = value.lastIndex;
        restorePrototype(value, copy, RegExp.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen, REGEXP_SKIP_KEYS);
        return copy;
    }
    if (value instanceof Map) {
        const copy = new Map();
        restorePrototype(value, copy, Map.prototype);
        seen.set(value, copy);
        for (const [k, v] of value.entries()) {
            copy.set(cloneValue(k, seen), cloneValue(v, seen));
        }
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (value instanceof Set) {
        const copy = new Set();
        restorePrototype(value, copy, Set.prototype);
        seen.set(value, copy);
        for (const v of value.values()) {
            copy.add(cloneValue(v, seen));
        }
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (value instanceof ArrayBuffer) {
        const copy = value.slice(0);
        restorePrototype(value, copy, ArrayBuffer.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (typeof SharedArrayBuffer !== "undefined" && value instanceof SharedArrayBuffer) {
        const copy = value.slice(0);
        restorePrototype(value, copy, SharedArrayBuffer.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (ArrayBuffer.isView(value)) {
        const bufferCopy = cloneValue(value.buffer, seen);
        if (value instanceof DataView) {
            const copy = new DataView(bufferCopy, value.byteOffset, value.byteLength);
            restorePrototype(value, copy, DataView.prototype);
            seen.set(value, copy);
            copyOwnProperties(value, copy, seen);
            return copy;
        }
        if (typeof Buffer !== "undefined" && Buffer.isBuffer(value)) {
            const copy = Buffer.from(bufferCopy, value.byteOffset, value.byteLength);
            seen.set(value, copy);
            copyOwnProperties(value, copy, seen);
            return copy;
        }
        const typed = value;
        const copy = new typed.constructor(bufferCopy, typed.byteOffset, typed.length);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (value instanceof Error) {
        const copy = new Error(value.message);
        Object.setPrototypeOf(copy, Object.getPrototypeOf(value));
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (value instanceof URL) {
        const copy = new URL(value.href);
        restorePrototype(value, copy, URL.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    if (value instanceof URLSearchParams) {
        const copy = new URLSearchParams(value);
        restorePrototype(value, copy, URLSearchParams.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, seen);
        return copy;
    }
    const copy = Object.create(Object.getPrototypeOf(value));
    seen.set(value, copy);
    copyOwnProperties(value, copy, seen);
    return copy;
};
export const deepClone = (value) => cloneValue(value, new WeakMap());
export const prepareCase = (input, want) => {
    const sample = deepClone(input);
    const expectedInput = deepClone(input);
    return {
        sample,
        check: (actual) => assertEvidenceEqual(actual, want(expectedInput), input),
    };
};
