import * as fc from "fast-check";
const copyOwnProperties = (source, target, seen, skipKey) => {
    for (const key of Reflect.ownKeys(source)) {
        if (key === skipKey)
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
const preservePrototype = (source, target, defaultProto) => {
    const proto = Object.getPrototypeOf(source);
    if (proto !== defaultProto) {
        Object.setPrototypeOf(target, proto);
    }
};
const cloneValue = (value, seen) => {
    if (value === null || typeof value !== "object") {
        return value;
    }
    if (seen.has(value)) {
        return seen.get(value);
    }
    if (fc.hasCloneMethod(value)) {
        const cloned = value[fc.cloneMethod]();
        seen.set(value, cloned);
        return cloned;
    }
    if (Array.isArray(value)) {
        const cloned = new Array(value.length);
        preservePrototype(value, cloned, Array.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof Date) {
        const cloned = new Date(value.getTime());
        preservePrototype(value, cloned, Date.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof RegExp) {
        const cloned = new RegExp(value.source, value.flags);
        cloned.lastIndex = value.lastIndex;
        preservePrototype(value, cloned, RegExp.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen, "lastIndex");
        return cloned;
    }
    if (value instanceof URL) {
        const cloned = new URL(value.href);
        preservePrototype(value, cloned, URL.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof URLSearchParams) {
        const cloned = new URLSearchParams(value);
        preservePrototype(value, cloned, URLSearchParams.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof Map) {
        const cloned = new Map();
        preservePrototype(value, cloned, Map.prototype);
        seen.set(value, cloned);
        for (const [k, v] of value.entries()) {
            cloned.set(cloneValue(k, seen), cloneValue(v, seen));
        }
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof Set) {
        const cloned = new Set();
        preservePrototype(value, cloned, Set.prototype);
        seen.set(value, cloned);
        for (const v of value.values()) {
            cloned.add(cloneValue(v, seen));
        }
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof ArrayBuffer) {
        const cloned = value.slice(0);
        seen.set(value, cloned);
        return cloned;
    }
    if (typeof SharedArrayBuffer === "function" && value instanceof SharedArrayBuffer) {
        return value;
    }
    if (value instanceof DataView) {
        const clonedBuffer = cloneValue(value.buffer, seen);
        const cloned = new DataView(clonedBuffer, value.byteOffset, value.byteLength);
        preservePrototype(value, cloned, DataView.prototype);
        seen.set(value, cloned);
        return cloned;
    }
    if (ArrayBuffer.isView(value)) {
        const clonedBuffer = cloneValue(value.buffer, seen);
        let cloned;
        if (typeof Buffer === "function" && Buffer.isBuffer(value)) {
            cloned = Buffer.from(clonedBuffer, value.byteOffset, value.byteLength);
        }
        else {
            const Ctor = value.constructor;
            const length = value.length;
            cloned = new Ctor(clonedBuffer, value.byteOffset, length);
        }
        seen.set(value, cloned);
        return cloned;
    }
    if (value instanceof Error) {
        const cloned = value instanceof AggregateError
            ? new AggregateError([], value.message)
            : new Error(value.message);
        Object.setPrototypeOf(cloned, Object.getPrototypeOf(value));
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof Boolean) {
        const cloned = new Boolean(value.valueOf());
        preservePrototype(value, cloned, Boolean.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof Number) {
        const cloned = new Number(value.valueOf());
        preservePrototype(value, cloned, Number.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen);
        return cloned;
    }
    if (value instanceof String) {
        const cloned = new String(value.valueOf());
        preservePrototype(value, cloned, String.prototype);
        seen.set(value, cloned);
        copyOwnProperties(value, cloned, seen, "length");
        return cloned;
    }
    const cloned = Object.create(Object.getPrototypeOf(value));
    seen.set(value, cloned);
    copyOwnProperties(value, cloned, seen);
    return cloned;
};
export const cloneInput = (value) => cloneValue(value, new WeakMap());
