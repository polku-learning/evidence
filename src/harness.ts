import { registerBoundary } from "./boundary-store.js";
import type { RuntimeBoundary } from "./types.js";

export interface BoundaryOptions<K extends string, W> {
  readonly close?: ((world: W) => void | Promise<void>) | undefined;
  readonly kind: K;
  readonly open: () => W | Promise<W>;
}

export const mintRuntimeBoundary = <K extends string, W>(
  options: BoundaryOptions<K, W>
): RuntimeBoundary<K, W> => {
  if (typeof options.kind !== "string" || options.kind.trim().length === 0) {
    throw new TypeError("mintRuntimeBoundary() requires a non-empty kind");
  }
  if (typeof options.open !== "function") {
    throw new TypeError("mintRuntimeBoundary() requires an open() function");
  }
  const token = Object.freeze({ kind: options.kind }) as RuntimeBoundary<K, W>;
  registerBoundary(token, {
    abortController: undefined,
    activeCount: 0,
    close: options.close,
    open: options.open,
    opening: undefined,
  });
  return token;
};

export type { RuntimeBoundary } from "./types.js";
