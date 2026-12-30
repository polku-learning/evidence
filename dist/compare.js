import { inspect, isDeepStrictEqual, types } from "node:util";
import { Deserializer, Serializer } from "node:v8";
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
    if (p === Object.prototype || p === null)
        return true;
    if (Object.getPrototypeOf(p) !== null)
        return false;
    const ctor = p.constructor;
    return (typeof ctor === "function" &&
        ctor.prototype === p &&
        Function.prototype.toString.call(ctor) === "function Object() { [native code] }");
};
const isBuiltinObservable = (v) => types.isDate(v) || types.isRegExp(v) || types.isMap(v) || types.isSet(v) || types.isWeakMap(v) || types.isWeakSet(v) || types.isNativeError(v) || types.isArrayBuffer(v) || types.isSharedArrayBuffer(v) || ArrayBuffer.isView(v) || (v instanceof URL) || (v instanceof URLSearchParams) || types.isNumberObject(v) || types.isStringObject(v) || types.isBooleanObject(v) || types.isSymbolObject(v) || types.isBigIntObject(v);
const enumerableOwnKeys = (v) => Reflect.ownKeys(v).filter((k) => Object.getOwnPropertyDescriptor(v, k)?.enumerable);
const isInstanceWithoutOwnFields = (v) => !Array.isArray(v) && !isPlainObject(v) && enumerableOwnKeys(v).length === 0;
const isOpaqueInstance = (v) => isInstanceWithoutOwnFields(v) && !isBuiltinObservable(v);
const mayHaveOpaqueInputState = (v) => typeof v === "object" && v !== null && isInstanceWithoutOwnFields(v) &&
    (!isBuiltinObservable(v) || fc.hasCloneMethod(v));
export const sameFiniteInput = (a, b) => {
    if (Object.is(a, b))
        return true;
    if (mayHaveOpaqueInputState(a) && mayHaveOpaqueInputState(b))
        return false;
    if (!isDeepStrictEqual(a, b))
        return false;
    return typeof a === "object" && a !== null && typeof b === "object" && b !== null
        ? isDeepStrictEqual(Object.getOwnPropertyDescriptors(a), Object.getOwnPropertyDescriptors(b))
        : true;
};
const containsOpaqueInstance = (root) => {
    const seen = new WeakSet();
    const walk = (value) => {
        if (value === null || typeof value !== "object")
            return false;
        if (seen.has(value))
            return false;
        seen.add(value);
        if (types.isMap(value)) {
            for (const [k, val] of Map.prototype.entries.call(value))
                if (walk(k) || walk(val))
                    return true;
        }
        else if (types.isSet(value)) {
            for (const item of Set.prototype.values.call(value))
                if (walk(item))
                    return true;
        }
        if (isOpaqueInstance(value))
            return true;
        for (const key of Reflect.ownKeys(value)) {
            const desc = Object.getOwnPropertyDescriptor(value, key);
            if (desc && "value" in desc && walk(desc.value))
                return true;
        }
        return false;
    };
    return walk(root);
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
const containsNestedThenable = (root) => {
    const seen = new WeakSet();
    const contains = (value) => {
        if (value === null || (typeof value !== "object" && typeof value !== "function"))
            return false;
        if (seen.has(value))
            return false;
        seen.add(value);
        // The caller has already checked the root then method; do not read it again.
        if (value !== root && getThenMethod(value) !== undefined)
            return true;
        if (types.isMap(value)) {
            for (const [k, v] of Map.prototype.entries.call(value)) {
                if (contains(k) || contains(v))
                    return true;
            }
        }
        else if (types.isSet(value)) {
            for (const item of Set.prototype.values.call(value)) {
                if (contains(item))
                    return true;
            }
        }
        for (const key of Reflect.ownKeys(value)) {
            const desc = Object.getOwnPropertyDescriptor(value, key);
            if (desc && "value" in desc && contains(desc.value))
                return true;
        }
        return false;
    };
    return contains(root);
};
const assertValidEvidenceShape = (v, phase) => {
    if (containsNestedThenable(v)) {
        throw new SyncOnlyError(phase === "want" ? "want() must be synchronous" : "run() must be synchronous");
    }
    if (containsOpaqueInstance(v))
        throw new Error(phase === "run" ? MISSING_RUN_EVIDENCE : MISSING_WANT_EVIDENCE);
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
const readIntrinsic = (proto, key, target) => Object.getOwnPropertyDescriptor(proto, key).get.call(target);
const readRegExpSource = (value) => readIntrinsic(RegExp.prototype, "source", value);
const readRegExpFlags = (value) => readIntrinsic(RegExp.prototype, "flags", value);
const isResizableArrayBuffer = (value) => {
    const desc = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resizable");
    return desc?.get ? Boolean(desc.get.call(value)) : false;
};
const isDetachedArrayBuffer = (value) => {
    const desc = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "detached");
    return desc?.get ? Boolean(desc.get.call(value)) : false;
};
const isGrowableSharedArrayBuffer = (value) => {
    const desc = Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, "growable");
    return desc?.get ? Boolean(desc.get.call(value)) : false;
};
const isSharedViewLengthTracking = (view) => {
    const serializer = new Serializer();
    serializer._getSharedArrayBufferId = () => 0;
    serializer.writeHeader();
    serializer.writeValue(view);
    const bytes = serializer.releaseBuffer();
    const flags = bytes[bytes.length - 1] ?? 0;
    return (flags & 1) !== 0;
};
const cloneResizableArrayBufferView = (view, sourceBuffer, targetBuffer) => {
    const serializer = new Serializer();
    serializer.transferArrayBuffer(0, sourceBuffer);
    serializer.writeHeader();
    serializer.writeValue(view);
    const bytes = serializer.releaseBuffer();
    const deserializer = new Deserializer(bytes);
    deserializer.transferArrayBuffer(0, targetBuffer);
    deserializer.readHeader();
    return deserializer.readValue();
};
const cloneBoxedPrimitive = (value) => {
    if (types.isNumberObject(value)) {
        try {
            return { baseProto: Number.prototype, copy: new Number(Number.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (types.isStringObject(value)) {
        try {
            return { baseProto: String.prototype, copy: new String(String.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (types.isBooleanObject(value)) {
        try {
            return { baseProto: Boolean.prototype, copy: new Boolean(Boolean.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (types.isSymbolObject(value)) {
        try {
            return { baseProto: Symbol.prototype, copy: Object(Symbol.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    if (types.isBigIntObject(value)) {
        try {
            return { baseProto: BigInt.prototype, copy: Object(BigInt.prototype.valueOf.call(value)) };
        }
        catch {
            return undefined;
        }
    }
    return undefined;
};
const preserveIntegrity = (source, target) => {
    // Own descriptors were copied already; only the extensibility bit remains.
    if (!Object.isExtensible(source))
        Object.preventExtensions(target);
};
const restorePrototype = (source, target, baseProto) => {
    const proto = Object.getPrototypeOf(source);
    if (proto !== baseProto) {
        Object.setPrototypeOf(target, proto);
    }
};
const copyOwnProperties = (source, target, transform) => {
    for (const key of Reflect.ownKeys(source)) {
        const existing = Object.getOwnPropertyDescriptor(target, key);
        if (existing && !existing.configurable && !("value" in existing && existing.writable))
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
    if (types.isMap(obj)) {
        for (const [k, val] of Map.prototype.entries.call(obj)) {
            if (typeof k === "object" && k !== null)
                visit(k);
            if (typeof val === "object" && val !== null)
                visit(val);
        }
    }
    else if (types.isSet(obj)) {
        for (const item of Set.prototype.values.call(obj)) {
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
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (types.isMap(value)) {
        const shadow = new Map();
        restorePrototype(value, shadow, Map.prototype);
        seen.set(value, shadow);
        for (const [k, v] of Map.prototype.entries.call(value)) {
            Map.prototype.set.call(shadow, transform(k), transform(v));
        }
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (types.isSet(value)) {
        const shadow = new Set();
        restorePrototype(value, shadow, Set.prototype);
        seen.set(value, shadow);
        for (const item of Set.prototype.values.call(value)) {
            Set.prototype.add.call(shadow, transform(item));
        }
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (types.isDate(value)) {
        const shadow = new Date(Date.prototype.getTime.call(value));
        restorePrototype(value, shadow, Date.prototype);
        seen.set(value, shadow);
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (types.isRegExp(value)) {
        const shadow = new RegExp(readRegExpSource(value), readRegExpFlags(value));
        restorePrototype(value, shadow, RegExp.prototype);
        seen.set(value, shadow);
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (types.isNativeError(value)) {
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
    if (types.isWeakMap(value)) {
        const shadow = new WeakMap();
        restorePrototype(value, shadow, WeakMap.prototype);
        seen.set(value, shadow);
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (types.isWeakSet(value)) {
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
    const hasScheduler = typeof v === "object" && v !== null && hasNestedScheduler(v);
    const target = hasScheduler ? shadowValue(v, collectSchedulerAncestors(v), new WeakMap()) : v;
    return inspect(target, { compact: true, customInspect: hasScheduler, depth: null, maxArrayLength: Infinity, maxStringLength: Infinity, sorted: true });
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
                const hasActual = Object.hasOwn(actual, i);
                const hasExpected = Object.hasOwn(expected, i);
                if (!hasActual && hasExpected)
                    out.push(`  ${path}[${i}]: missing (expected ${inline(expected[i])})`);
                else if (hasActual && !hasExpected)
                    out.push(`  ${path}[${i}]: extra ${inline(actual[i])}`);
                else if (hasActual && hasExpected)
                    collectDiffs(actual[i], expected[i], `${path}[${i}]`, out, seen);
            }
            const extraKeys = new Set([...enumerableOwnKeys(actual), ...enumerableOwnKeys(expected)]);
            for (const k of extraKeys) {
                if (typeof k === "string" && (k === "length" || (/^\d+$/.test(k) && Number(k) < Math.max(actual.length, expected.length))))
                    continue;
                const next = `${path}[${String(k)}]`;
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
    if (isPlainObject(actual) && isPlainObject(expected)) {
        const active = enterPair(seen, actual, expected);
        if (!active) {
            if (!isDeepStrictEqual(actual, expected))
                out.push(`  ${path}: [Circular]`);
            return;
        }
        try {
            const keys = [...new Set([...enumerableOwnKeys(expected), ...enumerableOwnKeys(actual)])].sort((a, b) => String(a).localeCompare(String(b)));
            for (const k of keys) {
                const next = typeof k === "symbol" ? `${path}[${String(k)}]` : (path === "$" ? `.${k}` : `${path}.${k}`);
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
const materializeObserved = (root) => {
    const seen = new WeakMap();
    const walk = (value) => {
        if (value === null || typeof value !== "object")
            return value;
        if (seen.has(value))
            return seen.get(value);
        if (Array.isArray(value)) {
            const copy = new Array(value.length);
            seen.set(value, copy);
            for (const key of Reflect.ownKeys(value)) {
                if (key === "length")
                    continue;
                const desc = Object.getOwnPropertyDescriptor(value, key);
                if (!desc)
                    continue;
                const observed = "value" in desc ? walk(desc.value) : desc.get ? walk(desc.get.call(value)) : undefined;
                Object.defineProperty(copy, key, { configurable: desc.configurable, enumerable: desc.enumerable, value: observed, writable: "value" in desc ? desc.writable : true });
            }
            return copy;
        }
        if (types.isMap(value)) {
            const copy = new Map();
            seen.set(value, copy);
            for (const [k, v] of Map.prototype.entries.call(value))
                copy.set(walk(k), walk(v));
            for (const key of Reflect.ownKeys(value)) {
                const desc = Object.getOwnPropertyDescriptor(value, key);
                if (!desc)
                    continue;
                const observed = "value" in desc ? walk(desc.value) : desc.get ? walk(desc.get.call(value)) : undefined;
                Object.defineProperty(copy, key, { configurable: desc.configurable, enumerable: desc.enumerable, value: observed, writable: "value" in desc ? desc.writable : true });
            }
            return copy;
        }
        if (types.isSet(value)) {
            const copy = new Set();
            seen.set(value, copy);
            for (const item of Set.prototype.values.call(value))
                copy.add(walk(item));
            for (const key of Reflect.ownKeys(value)) {
                const desc = Object.getOwnPropertyDescriptor(value, key);
                if (!desc)
                    continue;
                const observed = "value" in desc ? walk(desc.value) : desc.get ? walk(desc.get.call(value)) : undefined;
                Object.defineProperty(copy, key, { configurable: desc.configurable, enumerable: desc.enumerable, value: observed, writable: "value" in desc ? desc.writable : true });
            }
            return copy;
        }
        if (!isPlainObject(value))
            return value;
        const copy = Object.create(Object.getPrototypeOf(value));
        seen.set(value, copy);
        for (const key of Reflect.ownKeys(value)) {
            const desc = Object.getOwnPropertyDescriptor(value, key);
            if (!desc)
                continue;
            const observed = "value" in desc ? walk(desc.value) : desc.get ? walk(desc.get.call(value)) : undefined;
            Object.defineProperty(copy, key, { configurable: desc.configurable, enumerable: desc.enumerable, value: observed, writable: "value" in desc ? desc.writable : true });
        }
        return copy;
    };
    return walk(root);
};
export const assertEvidenceEqual = (actual, expected, input) => {
    const materializedActual = materializeObserved(actual);
    const materializedExpected = materializeObserved(expected);
    const expectedThen = getThenMethod(materializedExpected);
    if (expectedThen !== undefined)
        suppressRejectionWithThen(materializedExpected, expectedThen);
    assertValidEvidence(materializedActual, "run");
    if (expectedThen !== undefined) {
        throw new SyncOnlyError("want() must be synchronous");
    }
    assertValidEvidenceShape(materializedExpected, "want");
    if (isDeepStrictEqual(materializedActual, materializedExpected))
        return;
    const diffs = [];
    collectDiffs(materializedActual, materializedExpected, "$", diffs);
    if (diffs.length === 0) {
        diffs.push(`  $: expected ${inline(materializedExpected)}, received ${inline(materializedActual)}`);
    }
    const lines = ["Evidence mismatch:"];
    if (input !== undefined)
        lines.push(`Input: ${inline(input)}`);
    lines.push("Diff:", ...diffs, "Expected:", show(materializedExpected), "Received:", show(materializedActual));
    const err = new Error(lines.join("\n"));
    err.actual = materializedActual;
    err.expected = materializedExpected;
    err.showDiff = true;
    throw err;
};
const cloneValue = (value, seen, preserveReplayables = false, urlOwners = new WeakMap()) => {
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
    if (types.isWeakMap(value) || types.isWeakSet(value)) {
        return value;
    }
    const cloneChild = (v) => cloneValue(v, seen, preserveReplayables, urlOwners);
    if (Array.isArray(value)) {
        const copy = new Array(value.length);
        restorePrototype(value, copy, Array.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isDate(value)) {
        const copy = new Date(Date.prototype.getTime.call(value));
        restorePrototype(value, copy, Date.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isRegExp(value)) {
        const copy = new RegExp(readRegExpSource(value), readRegExpFlags(value));
        restorePrototype(value, copy, RegExp.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isMap(value)) {
        const copy = new Map();
        restorePrototype(value, copy, Map.prototype);
        seen.set(value, copy);
        for (const [k, v] of Map.prototype.entries.call(value)) {
            Map.prototype.set.call(copy, cloneValue(k, seen, preserveReplayables, urlOwners), cloneValue(v, seen, preserveReplayables, urlOwners));
        }
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isSet(value)) {
        const copy = new Set();
        restorePrototype(value, copy, Set.prototype);
        seen.set(value, copy);
        for (const v of Set.prototype.values.call(value)) {
            Set.prototype.add.call(copy, cloneValue(v, seen, preserveReplayables, urlOwners));
        }
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isArrayBuffer(value)) {
        if (isDetachedArrayBuffer(value)) {
            throw new TypeError("Cannot clone a detached ArrayBuffer");
        }
        const byteLength = readIntrinsic(ArrayBuffer.prototype, "byteLength", value);
        const ArrayBufferCtor = ArrayBuffer;
        const copy = isResizableArrayBuffer(value)
            ? new ArrayBufferCtor(byteLength, { maxByteLength: readIntrinsic(ArrayBuffer.prototype, "maxByteLength", value) })
            : new ArrayBuffer(byteLength);
        new Uint8Array(copy).set(new Uint8Array(value, 0, byteLength));
        restorePrototype(value, copy, ArrayBuffer.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isSharedArrayBuffer(value)) {
        const byteLength = readIntrinsic(SharedArrayBuffer.prototype, "byteLength", value);
        const SharedArrayBufferCtor = SharedArrayBuffer;
        const copy = isGrowableSharedArrayBuffer(value)
            ? new SharedArrayBufferCtor(byteLength, { maxByteLength: readIntrinsic(SharedArrayBuffer.prototype, "maxByteLength", value) })
            : new SharedArrayBuffer(byteLength);
        new Uint8Array(copy).set(new Uint8Array(value, 0, byteLength));
        restorePrototype(value, copy, SharedArrayBuffer.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (ArrayBuffer.isView(value)) {
        const dataView = types.isDataView(value);
        const viewPrototype = dataView ? DataView.prototype : Object.getPrototypeOf(Uint8Array.prototype);
        const intrinsic = (key) => Object.getOwnPropertyDescriptor(viewPrototype, key).get.call(value);
        const sourceBuffer = intrinsic("buffer");
        const bufferCopy = cloneValue(sourceBuffer, seen, preserveReplayables, urlOwners);
        if (seen.has(value))
            return seen.get(value);
        if (types.isArrayBuffer(sourceBuffer) && isResizableArrayBuffer(sourceBuffer)) {
            const copy = cloneResizableArrayBufferView(value, sourceBuffer, bufferCopy);
            restorePrototype(value, copy, Object.getPrototypeOf(copy));
            seen.set(value, copy);
            copyOwnProperties(value, copy, cloneChild);
            preserveIntegrity(value, copy);
            return copy;
        }
        const byteOffset = intrinsic("byteOffset");
        const lengthTracking = types.isSharedArrayBuffer(sourceBuffer) &&
            isGrowableSharedArrayBuffer(sourceBuffer) &&
            isSharedViewLengthTracking(value);
        if (dataView) {
            const copy = lengthTracking
                ? new DataView(bufferCopy, byteOffset)
                : new DataView(bufferCopy, byteOffset, intrinsic("byteLength"));
            restorePrototype(value, copy, DataView.prototype);
            seen.set(value, copy);
            copyOwnProperties(value, copy, cloneChild);
            preserveIntegrity(value, copy);
            return copy;
        }
        const tag = intrinsic(Symbol.toStringTag);
        const nativeConstructor = typeof tag === "string" ? Reflect.get(globalThis, tag) : undefined;
        if (typeof nativeConstructor !== "function")
            throw new TypeError("Cannot clone typed array without its native constructor");
        const TypedArray = nativeConstructor;
        const copy = lengthTracking
            ? new TypedArray(bufferCopy, byteOffset)
            : new TypedArray(bufferCopy, byteOffset, intrinsic("length"));
        restorePrototype(value, copy, Object.getPrototypeOf(copy));
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isNativeError(value)) {
        const copy = new Error(value.message);
        Object.setPrototypeOf(copy, Object.getPrototypeOf(value));
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (value instanceof URL) {
        const copy = new URL(value.href);
        restorePrototype(value, copy, URL.prototype);
        seen.set(value, copy);
        seen.set(value.searchParams, copy.searchParams);
        restorePrototype(value.searchParams, copy.searchParams, URLSearchParams.prototype);
        copyOwnProperties(value.searchParams, copy.searchParams, cloneChild);
        preserveIntegrity(value.searchParams, copy.searchParams);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (value instanceof URLSearchParams) {
        const owner = urlOwners.get(value);
        if (owner && seen.has(owner))
            return seen.get(owner).searchParams;
        if (owner) {
            const ownerCopy = cloneValue(owner, seen, preserveReplayables, urlOwners);
            return ownerCopy.searchParams;
        }
        const copy = new URLSearchParams(value);
        restorePrototype(value, copy, URLSearchParams.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    const boxed = cloneBoxedPrimitive(value);
    if (boxed) {
        restorePrototype(value, boxed.copy, boxed.baseProto);
        seen.set(value, boxed.copy);
        copyOwnProperties(value, boxed.copy, cloneChild);
        preserveIntegrity(value, boxed.copy);
        return boxed.copy;
    }
    const copy = Object.create(Object.getPrototypeOf(value));
    seen.set(value, copy);
    copyOwnProperties(value, copy, cloneChild);
    preserveIntegrity(value, copy);
    return copy;
};
const buildUrlOwners = (root) => {
    const owners = new WeakMap();
    const seen = new WeakSet();
    const walk = (value) => {
        if (value === null || typeof value !== "object" || seen.has(value))
            return;
        seen.add(value);
        if (value instanceof URL) {
            owners.set(value.searchParams, value);
            walk(value.searchParams);
        }
        if (types.isMap(value)) {
            for (const [k, v] of Map.prototype.entries.call(value)) {
                walk(k);
                walk(v);
            }
        }
        else if (types.isSet(value)) {
            for (const item of Set.prototype.values.call(value))
                walk(item);
        }
        else {
            for (const key of Reflect.ownKeys(value)) {
                const desc = Object.getOwnPropertyDescriptor(value, key);
                if (desc && "value" in desc)
                    walk(desc.value);
            }
        }
    };
    walk(root);
    return owners;
};
export const deepClone = (value) => cloneValue(value, new WeakMap(), false, buildUrlOwners(value));
export const prepareCase = (input, want, source) => {
    const owners = buildUrlOwners(input);
    const sample = cloneValue(input, new WeakMap(), source === "arb", owners);
    const expected = want(cloneValue(input, new WeakMap(), false, owners));
    return {
        sample,
        check: (actual) => assertEvidenceEqual(actual, expected, input),
    };
};
