import { registerBoundary } from "./boundary-store.js";
export const mintRuntimeBoundary = (options) => {
    if (typeof options.kind !== "string" || options.kind.trim().length === 0) {
        throw new TypeError("mintRuntimeBoundary() requires a non-empty kind");
    }
    if (typeof options.open !== "function") {
        throw new TypeError("mintRuntimeBoundary() requires an open() function");
    }
    const token = Object.freeze({ kind: options.kind });
    registerBoundary(token, {
        abortController: undefined,
        activeCount: 0,
        close: options.close,
        open: options.open,
        opening: undefined,
    });
    return token;
};
