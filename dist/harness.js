import { registerBoundary } from "./boundary-store.js";
export const mintRuntimeBoundary = (options) => {
    if (typeof options.kind !== "string" || options.kind.trim().length === 0) {
        throw new TypeError("mintRuntimeBoundary() requires a non-empty kind");
    }
    if (typeof options.open !== "function") {
        throw new TypeError("mintRuntimeBoundary() requires an open() function");
    }
    if (options.close !== undefined && typeof options.close !== "function") {
        throw new TypeError("mintRuntimeBoundary() requires close to be a function when provided");
    }
    const token = Object.freeze({ kind: options.kind });
    registerBoundary(token, {
        activeCount: 0,
        close: options.close,
        open: options.open,
        opening: undefined,
    });
    return token;
};
