import { registerBoundary } from "./boundary-store.js";
import type { RuntimeBoundary, ValidSpec } from "./types.js";

export interface BoundaryOptions<K extends string, W> {
  readonly close?: ((world: Awaited<W>) => void | PromiseLike<void>) | undefined;
  readonly kind: K & ValidSpec<K>;
  readonly open: (signal: AbortSignal) => W | PromiseLike<NoInfer<W>>;
}

export interface AsyncUnionBoundaryOptions<K extends string, R> extends BoundaryOptions<K, R> {
  readonly open: (signal: AbortSignal) => R;
}

export function mintRuntimeBoundary<K extends string, W>(
  options: BoundaryOptions<K, W>
): RuntimeBoundary<K, Awaited<W>> {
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
  const token = Object.freeze({ kind: kind as K }) as RuntimeBoundary<K, Awaited<W>>;
  registerBoundary(token, {
    close,
    closing: undefined,
    closingBarriers: new Set(),
    open: (signal: AbortSignal) => Promise.resolve<W>(open(signal)),
    span: undefined,
  });
  return token;
}

export type { RuntimeBoundary, ValidSpec } from "./types.js";
