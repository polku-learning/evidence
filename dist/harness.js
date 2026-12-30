import { registerBoundary } from "./boundary-store.js";
export function mintRuntimeBoundary(options) {
    const { kind, open, close } = options;
    if (typeof kind !== "string" || kind.trim().length === 0) {
        throw new TypeError("mintRuntimeBoundary() requires a non-empty kind");
    }
    if (typeof open !== "function") {
        throw new TypeError("mintRuntimeBoundary() requires an open() function");
    }
    if (close !== undefined && typeof close !== "function") {
        throw new TypeError("mintRuntimeBoundary() requires close to be a function when provided");
    }
    const token = Object.freeze({ kind: kind });
    registerBoundary(token, {
        close,
        closing: undefined,
        closingBarriers: new Set(),
        open: (signal) => Promise.resolve(open(signal)),
        span: undefined,
    });
    return token;
}
