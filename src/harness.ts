import { registerBoundary } from "./boundary-store.ts";
import type { RuntimeBoundary } from "./types.ts";

export interface BoundaryOptions<K extends string, R> {
  readonly close?: (world: Awaited<R>) => void | PromiseLike<void>;
  readonly kind: K;
  readonly open: () => R;
}

export const mintRuntimeBoundary = <K extends string, R>(
  options: BoundaryOptions<K, R>
): RuntimeBoundary<K, Awaited<R>> => {
  if (typeof options.kind !== "string" || options.kind.trim().length === 0) {
    throw new TypeError("mintRuntimeBoundary() requires a non-empty kind");
  }
  if (typeof options.open !== "function") {
    throw new TypeError("mintRuntimeBoundary() requires an open() function");
  }
  const token = Object.freeze({ kind: options.kind }) as RuntimeBoundary<K, Awaited<R>>;
  registerBoundary(token, {
    activeCount: 0,
    close: options.close,
    open: options.open as () => Awaited<R> | PromiseLike<Awaited<R>>,
    opening: undefined,
  });
  return token;
};

export type { RuntimeBoundary } from "./types.ts";
