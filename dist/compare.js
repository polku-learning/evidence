import { randomBytes } from "node:crypto";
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
const containsOpaqueInstance = (root) => {
    const seen = new WeakSet();
    const walk = (value) => {
        if (value === null || typeof value !== "object")
            return false;
        if (seen.has(value))
            return false;
        seen.add(value);
        if (!Array.isArray(value) && !isPlainObject(value) && !isBuiltinObservable(value) && enumerableOwnKeys(value).length === 0)
            return true;
        let opaque = false;
        forEachObjectChild(value, (child) => {
            if (!opaque)
                opaque = walk(child);
        });
        return opaque;
    };
    return walk(root);
};
const parseArrayIndexKey = (key, length) => {
    if (typeof key !== "string")
        return undefined;
    const idx = Number(key);
    return Number.isInteger(idx) && idx >= 0 && idx < length && idx < 0xffffffff && String(idx) === key
        ? idx
        : undefined;
};
const getDenseArrayPrefixLength = (arr) => {
    let i = 0;
    while (i < arr.length && Object.hasOwn(arr, i)) {
        i += 1;
    }
    return i;
};
const hasObservedElement = (arr) => {
    for (const key of Object.keys(arr)) {
        if (parseArrayIndexKey(key, arr.length) !== undefined) {
            return true;
        }
    }
    return false;
};
const containsNestedThenable = (root) => {
    const seen = new WeakSet();
    let found = false;
    const walk = (value) => {
        if (value === null || (typeof value !== "object" && typeof value !== "function"))
            return;
        if (seen.has(value))
            return;
        seen.add(value);
        // The caller has already checked the root then method; do not read it again.
        if (value !== root) {
            const then = getThenMethod(value);
            if (then !== undefined) {
                found = true;
                suppressRejectionWithThen(value, then);
            }
        }
        if (types.isMap(value)) {
            for (const [k, v] of Map.prototype.entries.call(value)) {
                walk(k);
                walk(v);
            }
        }
        else if (types.isSet(value)) {
            for (const item of Set.prototype.values.call(value)) {
                walk(item);
            }
        }
        for (const key of Reflect.ownKeys(value)) {
            const desc = Object.getOwnPropertyDescriptor(value, key);
            if (desc && "value" in desc)
                walk(desc.value);
        }
    };
    walk(root);
    return found;
};
const getNonGetterThenMethod = (v) => {
    if ((typeof v !== "object" && typeof v !== "function") || v === null) {
        return undefined;
    }
    try {
        let cur = v;
        while (cur !== null) {
            const desc = Object.getOwnPropertyDescriptor(cur, "then");
            if (desc !== undefined) {
                return "value" in desc && typeof desc.value === "function"
                    ? desc.value
                    : undefined;
            }
            cur = Object.getPrototypeOf(cur);
        }
    }
    catch {
        // Ignore proxy trap errors during best-effort suppression.
    }
    return undefined;
};
const suppressKnownThenables = (root, alreadySuppressed) => {
    const seen = new WeakSet();
    const walk = (value) => {
        if (value === null || (typeof value !== "object" && typeof value !== "function"))
            return;
        if (seen.has(value))
            return;
        seen.add(value);
        if (!alreadySuppressed?.has(value)) {
            const then = getNonGetterThenMethod(value);
            if (then !== undefined) {
                suppressRejectionWithThen(value, then);
            }
            else if (types.isPromise(value)) {
                suppressRejectionWithThen(value, Promise.prototype.then);
            }
        }
        try {
            if (types.isMap(value)) {
                for (const [k, v] of Map.prototype.entries.call(value)) {
                    walk(k);
                    walk(v);
                }
            }
            else if (types.isSet(value)) {
                for (const item of Set.prototype.values.call(value)) {
                    walk(item);
                }
            }
            for (const key of Reflect.ownKeys(value)) {
                const desc = Object.getOwnPropertyDescriptor(value, key);
                if (desc && "value" in desc)
                    walk(desc.value);
            }
        }
        catch {
            // Ignore proxy trap errors during best-effort suppression.
        }
    };
    walk(root);
};
export const assertSyncWantValue = (v) => {
    let observed;
    try {
        observed = observeEvidence(v);
    }
    catch (err) {
        suppressKnownThenables(v);
        throw err;
    }
    if (observed.isThenable || observed.hasNestedThenable) {
        throw new SyncOnlyError("want() must be synchronous");
    }
    return observed.value;
};
const assertValidNonThenableShape = (v, phase) => {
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
const assertValidEvidenceShape = (v, phase) => {
    if (containsNestedThenable(v)) {
        throw new SyncOnlyError(phase === "want" ? "want() must be synchronous" : "run() must be synchronous");
    }
    assertValidNonThenableShape(v, phase);
};
export const assertValidEvidence = (v, phase) => {
    try {
        const then = getThenMethod(v);
        if (then !== undefined) {
            suppressRejectionWithThen(v, then);
            suppressKnownThenables(v, new WeakSet([v]));
            throw new SyncOnlyError(phase === "want" ? "want() must be synchronous" : "run() must be synchronous");
        }
        assertValidEvidenceShape(v, phase);
    }
    catch (err) {
        if (!(err instanceof SyncOnlyError)) {
            suppressKnownThenables(v);
        }
        throw err;
    }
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
const readViewIntrinsic = (view, key) => readIntrinsic(types.isDataView(view) ? DataView.prototype : Object.getPrototypeOf(Uint8Array.prototype), key, view);
const readRegExpSource = (value) => readIntrinsic(RegExp.prototype, "source", value);
const readRegExpFlags = (value) => readIntrinsic(RegExp.prototype, "flags", value);
const isResizableArrayBuffer = (value) => {
    const desc = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resizable");
    return desc?.get ? Boolean(desc.get.call(value)) : false;
};
const isDetachedArrayBuffer = (value) => {
    const desc = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "detached");
    if (desc?.get)
        return Boolean(desc.get.call(value));
    try {
        new Uint8Array(value);
        return false;
    }
    catch {
        return true;
    }
};
const detachArrayBuffer = (buffer) => {
    structuredClone(buffer, { transfer: [buffer] });
};
const isGrowableSharedArrayBuffer = (value) => {
    const desc = Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, "growable");
    return desc?.get ? Boolean(desc.get.call(value)) : false;
};
const serializeBufferView = (view, sourceBuffer) => {
    const serializer = new Serializer();
    if (types.isSharedArrayBuffer(sourceBuffer)) {
        serializer._getSharedArrayBufferId = () => 0;
    }
    else {
        serializer.transferArrayBuffer(0, sourceBuffer);
    }
    serializer.writeHeader();
    serializer.writeValue(view);
    return serializer.releaseBuffer();
};
const isViewLengthTracking = (view, sourceBuffer) => {
    const bytes = serializeBufferView(view, sourceBuffer);
    const flags = bytes[bytes.length - 1] ?? 0;
    return (flags & 1) !== 0;
};
const readInBoundsViewSnapshot = (view, serialized) => {
    const dataView = types.isDataView(view);
    const flags = serialized[serialized.length - 1] ?? 0;
    return {
        serialized,
        byteOffset: readViewIntrinsic(view, "byteOffset"),
        byteLength: readViewIntrinsic(view, "byteLength"),
        length: dataView ? undefined : readViewIntrinsic(view, "length"),
        lengthTracking: (flags & 1) !== 0,
    };
};
const inspectResizableArrayBufferView = (view, sourceBuffer) => {
    try {
        return readInBoundsViewSnapshot(view, serializeBufferView(view, sourceBuffer));
    }
    catch (err) {
        const byteLength = readIntrinsic(ArrayBuffer.prototype, "byteLength", sourceBuffer);
        const maxByteLength = readIntrinsic(ArrayBuffer.prototype, "maxByteLength", sourceBuffer);
        const resize = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resize")?.value;
        if (byteLength >= maxByteLength || typeof resize !== "function") {
            throw err;
        }
        let probe = byteLength;
        let lastError = err;
        try {
            while (probe < maxByteLength) {
                probe = Math.min(maxByteLength, Math.max(16, probe * 2));
                resize.call(sourceBuffer, probe);
                try {
                    return readInBoundsViewSnapshot(view, serializeBufferView(view, sourceBuffer));
                }
                catch (probeErr) {
                    lastError = probeErr;
                }
            }
        }
        finally {
            resize.call(sourceBuffer, byteLength);
        }
        throw lastError;
    }
};
const readViewMetadata = (view, sourceBuffer) => {
    if (types.isArrayBuffer(sourceBuffer) && isResizableArrayBuffer(sourceBuffer)) {
        return inspectResizableArrayBufferView(view, sourceBuffer);
    }
    const dataView = types.isDataView(view);
    return {
        byteOffset: readViewIntrinsic(view, "byteOffset"),
        byteLength: readViewIntrinsic(view, "byteLength"),
        length: dataView ? undefined : readViewIntrinsic(view, "length"),
        lengthTracking: types.isSharedArrayBuffer(sourceBuffer) &&
            isGrowableSharedArrayBuffer(sourceBuffer) &&
            isViewLengthTracking(view, sourceBuffer),
    };
};
const cloneResizableArrayBufferView = (view, sourceBuffer, targetBuffer) => {
    const snapshot = inspectResizableArrayBufferView(view, sourceBuffer);
    const deserialize = () => {
        const deserializer = new Deserializer(snapshot.serialized);
        deserializer.transferArrayBuffer(0, targetBuffer);
        deserializer.readHeader();
        return deserializer.readValue();
    };
    const targetByteLength = readIntrinsic(ArrayBuffer.prototype, "byteLength", targetBuffer);
    const requiredByteLength = snapshot.lengthTracking
        ? snapshot.byteOffset
        : snapshot.byteOffset + snapshot.byteLength;
    if (requiredByteLength <= targetByteLength) {
        return deserialize();
    }
    const resize = Object.getOwnPropertyDescriptor(ArrayBuffer.prototype, "resize")?.value;
    if (typeof resize !== "function") {
        return deserialize();
    }
    resize.call(targetBuffer, requiredByteLength);
    try {
        return deserialize();
    }
    finally {
        resize.call(targetBuffer, targetByteLength);
    }
};
const cloneLiveArrayBuffer = (value) => {
    const byteLength = readIntrinsic(ArrayBuffer.prototype, "byteLength", value);
    const ArrayBufferCtor = ArrayBuffer;
    const copy = isResizableArrayBuffer(value)
        ? new ArrayBufferCtor(byteLength, { maxByteLength: readIntrinsic(ArrayBuffer.prototype, "maxByteLength", value) })
        : new ArrayBuffer(byteLength);
    new Uint8Array(copy).set(new Uint8Array(value, 0, byteLength));
    return copy;
};
const cloneSharedArrayBuffer = (value) => {
    const byteLength = readIntrinsic(SharedArrayBuffer.prototype, "byteLength", value);
    const SharedArrayBufferCtor = SharedArrayBuffer;
    const copy = isGrowableSharedArrayBuffer(value)
        ? new SharedArrayBufferCtor(byteLength, { maxByteLength: readIntrinsic(SharedArrayBuffer.prototype, "maxByteLength", value) })
        : new SharedArrayBuffer(byteLength);
    new Uint8Array(copy).set(new Uint8Array(value, 0, byteLength));
    return copy;
};
const cloneLiveArrayBufferView = (value, sourceBuffer, bufferCopy) => {
    if (types.isArrayBuffer(sourceBuffer) && isResizableArrayBuffer(sourceBuffer)) {
        return cloneResizableArrayBufferView(value, sourceBuffer, bufferCopy);
    }
    const dataView = types.isDataView(value);
    const intrinsic = (key) => readViewIntrinsic(value, key);
    const byteOffset = intrinsic("byteOffset");
    const lengthTracking = types.isSharedArrayBuffer(sourceBuffer) &&
        isGrowableSharedArrayBuffer(sourceBuffer) &&
        isViewLengthTracking(value, sourceBuffer);
    if (dataView) {
        return lengthTracking
            ? new DataView(bufferCopy, byteOffset)
            : new DataView(bufferCopy, byteOffset, intrinsic("byteLength"));
    }
    const tag = intrinsic(Symbol.toStringTag);
    const nativeConstructor = typeof tag === "string" ? Reflect.get(globalThis, tag) : undefined;
    if (typeof nativeConstructor !== "function") {
        throw new TypeError("Cannot clone typed array without its native constructor");
    }
    const TypedArray = nativeConstructor;
    return lengthTracking
        ? new TypedArray(bufferCopy, byteOffset)
        : new TypedArray(bufferCopy, byteOffset, intrinsic("length"));
};
const createDetachedViewShadow = (value, liveZeroBuffer) => {
    if (types.isDataView(value)) {
        return new DataView(liveZeroBuffer);
    }
    const tag = readViewIntrinsic(value, Symbol.toStringTag);
    const nativeConstructor = typeof tag === "string" ? Reflect.get(globalThis, tag) : undefined;
    if (typeof nativeConstructor !== "function") {
        throw new TypeError("Cannot clone typed array without its native constructor");
    }
    const TypedArray = nativeConstructor;
    return new TypedArray(liveZeroBuffer);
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
const SCHEDULER_SENTINEL_TOKEN = randomBytes(8).toString("hex");
const createSchedulerSentinel = (scheduler) => Symbol(`Scheduler#${getSchedulerId(scheduler)}:${SCHEDULER_SENTINEL_TOKEN}`);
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
    else if (ArrayBuffer.isView(obj)) {
        const buffer = readViewIntrinsic(obj, "buffer");
        if (typeof buffer === "object" && buffer !== null)
            visit(buffer);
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
const shadowValue = (value, ancestors, seen, detachedBuffers) => {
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
    const transform = (v) => shadowValue(v, ancestors, seen, detachedBuffers);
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
    if (types.isArrayBuffer(value)) {
        const detached = isDetachedArrayBuffer(value);
        const shadow = detached ? new ArrayBuffer(0) : cloneLiveArrayBuffer(value);
        if (detached)
            detachedBuffers.push(shadow);
        restorePrototype(value, shadow, ArrayBuffer.prototype);
        seen.set(value, shadow);
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (types.isSharedArrayBuffer(value)) {
        const shadow = cloneSharedArrayBuffer(value);
        restorePrototype(value, shadow, SharedArrayBuffer.prototype);
        seen.set(value, shadow);
        copyOwnProperties(value, shadow, transform);
        return shadow;
    }
    if (ArrayBuffer.isView(value)) {
        const sourceBuffer = readViewIntrinsic(value, "buffer");
        const detached = types.isArrayBuffer(sourceBuffer) && isDetachedArrayBuffer(sourceBuffer);
        let bufferShadow;
        if (detached) {
            if (ancestors.has(sourceBuffer)) {
                const shadowed = shadowValue(sourceBuffer, ancestors, seen, detachedBuffers);
                bufferShadow = types.isArrayBuffer(shadowed) ? shadowed : new ArrayBuffer(0);
                if (bufferShadow !== shadowed)
                    detachedBuffers.push(bufferShadow);
            }
            else {
                const cachedBuffer = seen.get(sourceBuffer);
                if (types.isArrayBuffer(cachedBuffer)) {
                    bufferShadow = cachedBuffer;
                }
                else {
                    const tmpBuffer = new ArrayBuffer(0);
                    detachedBuffers.push(tmpBuffer);
                    restorePrototype(sourceBuffer, tmpBuffer, ArrayBuffer.prototype);
                    seen.set(sourceBuffer, tmpBuffer);
                    copyOwnProperties(sourceBuffer, tmpBuffer, transform);
                    bufferShadow = tmpBuffer;
                }
            }
        }
        else {
            const shadowed = shadowValue(sourceBuffer, ancestors, seen, detachedBuffers);
            if (types.isArrayBuffer(shadowed) || types.isSharedArrayBuffer(shadowed)) {
                bufferShadow = shadowed;
            }
            else {
                bufferShadow = types.isSharedArrayBuffer(sourceBuffer)
                    ? cloneSharedArrayBuffer(sourceBuffer)
                    : cloneLiveArrayBuffer(sourceBuffer);
            }
        }
        const cachedAfterBuffer = seen.get(value);
        if (cachedAfterBuffer !== undefined)
            return cachedAfterBuffer;
        const shadow = detached
            ? createDetachedViewShadow(value, bufferShadow)
            : cloneLiveArrayBufferView(value, sourceBuffer, bufferShadow);
        restorePrototype(value, shadow, Object.getPrototypeOf(shadow));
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
    let target = v;
    if (hasScheduler) {
        const detachedBuffers = [];
        target = shadowValue(v, collectSchedulerAncestors(v), new WeakMap(), detachedBuffers);
        for (const buffer of detachedBuffers) {
            detachArrayBuffer(buffer);
        }
    }
    return inspect(target, { compact: true, customInspect: false, depth: null, maxArrayLength: Infinity, maxStringLength: Infinity, sorted: false });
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
const safeCollectionPrototypes = new WeakMap();
const generatedSafeCollectionPrototypes = new WeakSet();
const observedToStringTagTokens = new WeakMap();
const getObservedToStringTagToken = (tag) => {
    let token = observedToStringTagTokens.get(tag);
    if (token === undefined) {
        token = Symbol("observed-toStringTag");
        observedToStringTagTokens.set(tag, token);
    }
    return token;
};
const toObservedToStringTagValue = (raw, observed) => typeof raw === "object" &&
    raw !== null &&
    observed !== raw &&
    !containsOpaqueInstance(observed)
    ? getObservedToStringTagToken(raw)
    : observed;
const getSafeConstructorName = (proto) => {
    const ctorDesc = Object.getOwnPropertyDescriptor(proto, "constructor");
    if (!ctorDesc || !("value" in ctorDesc) || typeof ctorDesc.value !== "function") {
        return undefined;
    }
    const nameDesc = Object.getOwnPropertyDescriptor(ctorDesc.value, "name");
    return nameDesc && "value" in nameDesc && typeof nameDesc.value === "string" && nameDesc.value.length > 0
        ? nameDesc.value
        : undefined;
};
const getSafeCollectionPrototype = (origProto, baseProto) => {
    if (origProto === baseProto || origProto === null)
        return origProto;
    if (generatedSafeCollectionPrototypes.has(origProto))
        return origProto;
    let byOrig = safeCollectionPrototypes.get(baseProto);
    if (!byOrig) {
        byOrig = new WeakMap();
        safeCollectionPrototypes.set(baseProto, byOrig);
    }
    let safeProto = byOrig.get(origProto);
    if (!safeProto) {
        safeProto = Object.create(baseProto);
        const ctor = function () { };
        const ctorName = getSafeConstructorName(origProto);
        if (ctorName !== undefined) {
            Object.defineProperty(ctor, "name", { configurable: true, value: ctorName });
        }
        Object.defineProperty(safeProto, "constructor", {
            configurable: true,
            enumerable: false,
            value: ctor,
            writable: true,
        });
        generatedSafeCollectionPrototypes.add(safeProto);
        byOrig.set(origProto, safeProto);
    }
    return safeProto;
};
const preserveSafeCollectionPrototype = (source, target, baseProto) => {
    const origProto = Object.getPrototypeOf(source);
    const safeProto = getSafeCollectionPrototype(origProto, baseProto);
    if (safeProto !== baseProto) {
        Object.setPrototypeOf(target, safeProto);
    }
};
const hasInheritedToStringTagOverride = (origProto, baseProto) => {
    let cur = origProto;
    while (cur !== null && cur !== baseProto && cur !== Object.prototype) {
        if (Object.hasOwn(cur, Symbol.toStringTag))
            return true;
        cur = Object.getPrototypeOf(cur);
    }
    return false;
};
const observeEvidence = (root) => {
    const seen = new WeakMap();
    const suppressed = new WeakSet();
    let isThenable = false;
    let hasNestedThenable = false;
    const isAsyncInvalid = () => isThenable || hasNestedThenable;
    const markThenable = (value, then) => {
        if (value === root) {
            isThenable = true;
        }
        else {
            hasNestedThenable = true;
        }
        if (!suppressed.has(value)) {
            suppressed.add(value);
            suppressRejectionWithThen(value, then);
        }
    };
    const inspectOwnOrInheritedThen = (value) => {
        if (Object.hasOwn(value, "then")) {
            const desc = Object.getOwnPropertyDescriptor(value, "then");
            const raw = desc
                ? "value" in desc
                    ? desc.value
                    : desc.get
                        ? desc.get.call(value)
                        : undefined
                : undefined;
            if (typeof raw === "function") {
                markThenable(value, raw);
                return { isThenable: true };
            }
            return { hasOwnThen: true, isThenable: false, ownThenRaw: raw };
        }
        if ("then" in value) {
            const then = value.then;
            if (typeof then === "function") {
                markThenable(value, then);
                return { isThenable: true };
            }
        }
        return { hasOwnThen: false, isThenable: false, ownThenRaw: undefined };
    };
    const materializeOwnProps = (value, copy, isArray, thenInfo) => {
        const arrayLength = isArray ? value.length : 0;
        let densePrefixLength;
        for (const key of Reflect.ownKeys(value)) {
            if (isAsyncInvalid())
                return;
            if (isArray && key === "length")
                continue;
            const desc = Object.getOwnPropertyDescriptor(value, key);
            if (!desc)
                continue;
            if (!("value" in desc) && !desc.enumerable) {
                let observeHiddenAccessor = key === Symbol.toStringTag;
                if (!observeHiddenAccessor && isArray) {
                    const idx = parseArrayIndexKey(key, arrayLength);
                    if (idx !== undefined) {
                        densePrefixLength ??= getDenseArrayPrefixLength(value);
                        observeHiddenAccessor = idx < densePrefixLength;
                    }
                }
                if (!observeHiddenAccessor)
                    continue;
            }
            const raw = key === "then" && thenInfo.hasOwnThen
                ? thenInfo.ownThenRaw
                : "value" in desc
                    ? desc.value
                    : desc.get
                        ? desc.get.call(value)
                        : undefined;
            const observed = walk(raw);
            if (isAsyncInvalid())
                return;
            const materializedValue = key === Symbol.toStringTag && !desc.enumerable
                ? toObservedToStringTagValue(raw, observed)
                : observed;
            Object.defineProperty(copy, key, {
                configurable: desc.configurable,
                enumerable: desc.enumerable,
                value: materializedValue,
                writable: "value" in desc ? desc.writable : true,
            });
        }
    };
    const materializeInheritedToStringTag = (source, target, baseProto) => {
        const origProto = Object.getPrototypeOf(source);
        if (origProto === baseProto ||
            origProto === null ||
            generatedSafeCollectionPrototypes.has(origProto) ||
            Object.hasOwn(source, Symbol.toStringTag) ||
            !hasInheritedToStringTagOverride(origProto, baseProto)) {
            return;
        }
        const tag = source[Symbol.toStringTag];
        const observed = walk(tag);
        if (isAsyncInvalid())
            return;
        Object.defineProperty(target, Symbol.toStringTag, {
            configurable: true,
            enumerable: false,
            value: toObservedToStringTagValue(tag, observed),
            writable: true,
        });
    };
    const walk = (value) => {
        if (isAsyncInvalid())
            return value;
        if (value === null || (typeof value !== "object" && typeof value !== "function"))
            return value;
        if (seen.has(value))
            return seen.get(value);
        if (typeof value === "function") {
            seen.set(value, value);
            const then = getThenMethod(value);
            if (then !== undefined) {
                markThenable(value, then);
                return value;
            }
            for (const key of Reflect.ownKeys(value)) {
                if (isAsyncInvalid())
                    return value;
                const desc = Object.getOwnPropertyDescriptor(value, key);
                if (desc && "value" in desc)
                    walk(desc.value);
            }
            return value;
        }
        if (Array.isArray(value)) {
            const copy = new Array(value.length);
            preserveSafeCollectionPrototype(value, copy, Array.prototype);
            seen.set(value, copy);
            const thenInfo = inspectOwnOrInheritedThen(value);
            if (thenInfo.isThenable)
                return copy;
            materializeOwnProps(value, copy, true, thenInfo);
            if (isAsyncInvalid())
                return copy;
            materializeInheritedToStringTag(value, copy, Array.prototype);
            return copy;
        }
        if (types.isMap(value)) {
            const copy = new Map();
            preserveSafeCollectionPrototype(value, copy, Map.prototype);
            seen.set(value, copy);
            const thenInfo = inspectOwnOrInheritedThen(value);
            if (thenInfo.isThenable)
                return copy;
            for (const [k, v] of Map.prototype.entries.call(value)) {
                const ok = walk(k);
                if (isAsyncInvalid())
                    return copy;
                const ov = walk(v);
                if (isAsyncInvalid())
                    return copy;
                Map.prototype.set.call(copy, ok, ov);
            }
            materializeOwnProps(value, copy, false, thenInfo);
            if (isAsyncInvalid())
                return copy;
            materializeInheritedToStringTag(value, copy, Map.prototype);
            return copy;
        }
        if (types.isSet(value)) {
            const copy = new Set();
            preserveSafeCollectionPrototype(value, copy, Set.prototype);
            seen.set(value, copy);
            const thenInfo = inspectOwnOrInheritedThen(value);
            if (thenInfo.isThenable)
                return copy;
            for (const item of Set.prototype.values.call(value)) {
                const oi = walk(item);
                if (isAsyncInvalid())
                    return copy;
                Set.prototype.add.call(copy, oi);
            }
            materializeOwnProps(value, copy, false, thenInfo);
            if (isAsyncInvalid())
                return copy;
            materializeInheritedToStringTag(value, copy, Set.prototype);
            return copy;
        }
        if (!isPlainObject(value)) {
            seen.set(value, value);
            const then = getThenMethod(value);
            if (then !== undefined) {
                markThenable(value, then);
                return value;
            }
            for (const key of Reflect.ownKeys(value)) {
                if (isAsyncInvalid())
                    return value;
                const desc = Object.getOwnPropertyDescriptor(value, key);
                if (desc && "value" in desc)
                    walk(desc.value);
            }
            return value;
        }
        const copy = Object.create(Object.getPrototypeOf(value));
        seen.set(value, copy);
        const thenInfo = inspectOwnOrInheritedThen(value);
        if (thenInfo.isThenable)
            return copy;
        materializeOwnProps(value, copy, false, thenInfo);
        return copy;
    };
    const value = walk(root);
    if (isAsyncInvalid()) {
        suppressKnownThenables(root, suppressed);
    }
    return { hasNestedThenable, isThenable, value };
};
export const assertEvidenceEqual = (actual, expected, input) => {
    let actualObserved;
    try {
        actualObserved = observeEvidence(actual);
    }
    catch (err) {
        suppressKnownThenables(actual);
        suppressKnownThenables(expected);
        throw err;
    }
    if (actualObserved.isThenable || actualObserved.hasNestedThenable) {
        suppressKnownThenables(expected);
        throw new SyncOnlyError("run() must be synchronous");
    }
    let expectedObserved;
    try {
        expectedObserved = observeEvidence(expected);
    }
    catch (err) {
        suppressKnownThenables(expected);
        throw err;
    }
    assertValidNonThenableShape(actualObserved.value, "run");
    if (expectedObserved.isThenable || expectedObserved.hasNestedThenable) {
        throw new SyncOnlyError("want() must be synchronous");
    }
    assertValidNonThenableShape(expectedObserved.value, "want");
    const materializedActual = actualObserved.value;
    const materializedExpected = expectedObserved.value;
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
        const copy = cloneLiveArrayBuffer(value);
        restorePrototype(value, copy, ArrayBuffer.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (types.isSharedArrayBuffer(value)) {
        const copy = cloneSharedArrayBuffer(value);
        restorePrototype(value, copy, SharedArrayBuffer.prototype);
        seen.set(value, copy);
        copyOwnProperties(value, copy, cloneChild);
        preserveIntegrity(value, copy);
        return copy;
    }
    if (ArrayBuffer.isView(value)) {
        const sourceBuffer = readViewIntrinsic(value, "buffer");
        const bufferCopy = cloneValue(sourceBuffer, seen, preserveReplayables, urlOwners);
        if (seen.has(value))
            return seen.get(value);
        const copy = cloneLiveArrayBufferView(value, sourceBuffer, bufferCopy);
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
        if (ArrayBuffer.isView(value))
            walk(readViewIntrinsic(value, "buffer"));
        forEachObjectChild(value, walk);
    };
    walk(root);
    return owners;
};
export const deepClone = (value) => cloneValue(value, new WeakMap(), false, buildUrlOwners(value));
const bytesEqual = (a, b) => {
    if (a.byteLength !== b.byteLength)
        return false;
    for (let i = 0; i < a.byteLength; i += 1) {
        if (a[i] !== b[i])
            return false;
    }
    return true;
};
const readBoxedPrimitive = (value) => {
    try {
        if (types.isNumberObject(value))
            return { kind: "number", value: Number.prototype.valueOf.call(value) };
        if (types.isStringObject(value))
            return { kind: "string", value: String.prototype.valueOf.call(value) };
        if (types.isBooleanObject(value))
            return { kind: "boolean", value: Boolean.prototype.valueOf.call(value) };
        if (types.isSymbolObject(value))
            return { kind: "symbol", value: Symbol.prototype.valueOf.call(value) };
        if (types.isBigIntObject(value))
            return { kind: "bigint", value: BigInt.prototype.valueOf.call(value) };
    }
    catch {
        return undefined;
    }
    return undefined;
};
const sameDescriptor = (a, b, state) => {
    if (!a || !b)
        return false;
    if (a.configurable !== b.configurable || a.enumerable !== b.enumerable)
        return false;
    const aData = "value" in a;
    const bData = "value" in b;
    if (aData !== bData)
        return false;
    if (aData)
        return a.writable === b.writable && sameInputNode(a.value, b.value, state);
    return Object.is(a.get, b.get) && Object.is(a.set, b.set);
};
const sameOwnDescriptors = (a, b, state) => {
    const keysA = Reflect.ownKeys(a);
    const keysB = Reflect.ownKeys(b);
    if (keysA.length !== keysB.length)
        return false;
    for (const [index, key] of keysA.entries()) {
        if (key !== keysB[index])
            return false;
        if (!sameDescriptor(Object.getOwnPropertyDescriptor(a, key), Object.getOwnPropertyDescriptor(b, key), state)) {
            return false;
        }
    }
    return true;
};
const sameInputNode = (a, b, state) => {
    if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
        return Object.is(a, b);
    }
    const hasA = state.idsA.has(a);
    const hasB = state.idsB.has(b);
    if (hasA || hasB)
        return hasA && hasB && state.idsA.get(a) === state.idsB.get(b);
    const id = state.nextId;
    state.nextId += 1;
    state.idsA.set(a, id);
    state.idsB.set(b, id);
    if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b))
        return false;
    if (Object.isExtensible(a) !== Object.isExtensible(b))
        return false;
    const customCloneA = fc.hasCloneMethod(a) && !Array.isArray(a) && !isPlainObject(a);
    const customCloneB = fc.hasCloneMethod(b) && !Array.isArray(b) && !isPlainObject(b);
    if (customCloneA || customCloneB)
        return a === b;
    if (types.isWeakMap(a) || types.isWeakMap(b) || types.isWeakSet(a) || types.isWeakSet(b))
        return a === b;
    if (Array.isArray(a) !== Array.isArray(b))
        return false;
    if (Array.isArray(a) && Array.isArray(b)) {
        return a.length === b.length && sameOwnDescriptors(a, b, state);
    }
    if (types.isDate(a) !== types.isDate(b))
        return false;
    if (types.isDate(a) && types.isDate(b)) {
        return Object.is(Date.prototype.getTime.call(a), Date.prototype.getTime.call(b)) && sameOwnDescriptors(a, b, state);
    }
    if (types.isRegExp(a) !== types.isRegExp(b))
        return false;
    if (types.isRegExp(a) && types.isRegExp(b)) {
        return readRegExpSource(a) === readRegExpSource(b) && readRegExpFlags(a) === readRegExpFlags(b) && sameOwnDescriptors(a, b, state);
    }
    if (types.isMap(a) !== types.isMap(b))
        return false;
    if (types.isMap(a) && types.isMap(b)) {
        const entriesA = Array.from(Map.prototype.entries.call(a));
        const entriesB = Array.from(Map.prototype.entries.call(b));
        if (entriesA.length !== entriesB.length)
            return false;
        for (let i = 0; i < entriesA.length; i += 1) {
            if (!sameInputNode(entriesA[i][0], entriesB[i][0], state))
                return false;
            if (!sameInputNode(entriesA[i][1], entriesB[i][1], state))
                return false;
        }
        return sameOwnDescriptors(a, b, state);
    }
    if (types.isSet(a) !== types.isSet(b))
        return false;
    if (types.isSet(a) && types.isSet(b)) {
        const valuesA = Array.from(Set.prototype.values.call(a));
        const valuesB = Array.from(Set.prototype.values.call(b));
        if (valuesA.length !== valuesB.length)
            return false;
        for (let i = 0; i < valuesA.length; i += 1) {
            if (!sameInputNode(valuesA[i], valuesB[i], state))
                return false;
        }
        return sameOwnDescriptors(a, b, state);
    }
    if (types.isArrayBuffer(a) !== types.isArrayBuffer(b))
        return false;
    if (types.isArrayBuffer(a) && types.isArrayBuffer(b)) {
        const detachedA = isDetachedArrayBuffer(a);
        if (detachedA !== isDetachedArrayBuffer(b))
            return false;
        if (detachedA)
            return a === b;
        const resizableA = isResizableArrayBuffer(a);
        if (resizableA !== isResizableArrayBuffer(b))
            return false;
        if (resizableA && readIntrinsic(ArrayBuffer.prototype, "maxByteLength", a) !== readIntrinsic(ArrayBuffer.prototype, "maxByteLength", b)) {
            return false;
        }
        return bytesEqual(new Uint8Array(a), new Uint8Array(b)) && sameOwnDescriptors(a, b, state);
    }
    if (types.isSharedArrayBuffer(a) !== types.isSharedArrayBuffer(b))
        return false;
    if (types.isSharedArrayBuffer(a) && types.isSharedArrayBuffer(b)) {
        const growableA = isGrowableSharedArrayBuffer(a);
        if (growableA !== isGrowableSharedArrayBuffer(b))
            return false;
        if (growableA && readIntrinsic(SharedArrayBuffer.prototype, "maxByteLength", a) !== readIntrinsic(SharedArrayBuffer.prototype, "maxByteLength", b)) {
            return false;
        }
        return bytesEqual(new Uint8Array(a), new Uint8Array(b)) && sameOwnDescriptors(a, b, state);
    }
    if (ArrayBuffer.isView(a) !== ArrayBuffer.isView(b))
        return false;
    if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
        const dataViewA = types.isDataView(a);
        if (dataViewA !== types.isDataView(b))
            return false;
        if (!dataViewA && readViewIntrinsic(a, Symbol.toStringTag) !== readViewIntrinsic(b, Symbol.toStringTag)) {
            return false;
        }
        const bufA = readViewIntrinsic(a, "buffer");
        const bufB = readViewIntrinsic(b, "buffer");
        const detachedA = types.isArrayBuffer(bufA) && isDetachedArrayBuffer(bufA);
        const detachedB = types.isArrayBuffer(bufB) && isDetachedArrayBuffer(bufB);
        if (detachedA !== detachedB)
            return false;
        if (detachedA)
            return a === b;
        const metaA = readViewMetadata(a, bufA);
        const metaB = readViewMetadata(b, bufB);
        if (metaA.byteOffset !== metaB.byteOffset)
            return false;
        if (metaA.lengthTracking !== metaB.lengthTracking)
            return false;
        if (!metaA.lengthTracking) {
            if (!dataViewA) {
                if (metaA.length !== metaB.length)
                    return false;
            }
            else if (metaA.byteLength !== metaB.byteLength) {
                return false;
            }
        }
        return sameInputNode(bufA, bufB, state) && sameOwnDescriptors(a, b, state);
    }
    if ((a instanceof URL) !== (b instanceof URL))
        return false;
    if (a instanceof URL && b instanceof URL) {
        return a.href === b.href && sameInputNode(a.searchParams, b.searchParams, state) && sameOwnDescriptors(a, b, state);
    }
    if ((a instanceof URLSearchParams) !== (b instanceof URLSearchParams))
        return false;
    if (a instanceof URLSearchParams && b instanceof URLSearchParams) {
        const entriesA = Array.from(URLSearchParams.prototype.entries.call(a));
        const entriesB = Array.from(URLSearchParams.prototype.entries.call(b));
        if (entriesA.length !== entriesB.length)
            return false;
        for (let i = 0; i < entriesA.length; i += 1) {
            if (entriesA[i][0] !== entriesB[i][0] || entriesA[i][1] !== entriesB[i][1])
                return false;
        }
        return sameOwnDescriptors(a, b, state);
    }
    const boxedA = readBoxedPrimitive(a);
    const boxedB = readBoxedPrimitive(b);
    if (boxedA !== undefined || boxedB !== undefined) {
        if (!boxedA || !boxedB || boxedA.kind !== boxedB.kind)
            return false;
        return Object.is(boxedA.value, boxedB.value) && sameOwnDescriptors(a, b, state);
    }
    if (!isPlainObject(a) && !isBuiltinObservable(a) && enumerableOwnKeys(a).length === 0)
        return a === b;
    return sameOwnDescriptors(a, b, state);
};
export const sameFiniteInput = (a, b) => {
    if (Object.is(a, b))
        return true;
    return sameInputNode(a, b, { idsA: new WeakMap(), idsB: new WeakMap(), nextId: 0 });
};
export const prepareCase = (input, want, source) => {
    const owners = buildUrlOwners(input);
    const sample = cloneValue(input, new WeakMap(), source === "arb", owners);
    const expected = assertSyncWantValue(want(cloneValue(input, new WeakMap(), false, owners)));
    return {
        sample,
        check: (actual) => assertEvidenceEqual(actual, expected, input),
    };
};
