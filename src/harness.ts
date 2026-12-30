import { registerBoundary } from "./boundary-store.js";
import type { RuntimeBoundary, ValidSpec } from "./types.js";

type IsThenable<W> = [W] extends [never]
  ? false
  : true extends (W extends PromiseLike<unknown> ? true : false)
    ? true
    : false;

export interface BoundaryOptions<K extends string, W> {
  readonly close?: ((world: W) => void | PromiseLike<void>) | undefined;
  readonly kind: K & ValidSpec<K>;
  readonly open: () => W | PromiseLike<W>;
}

export interface AsyncUnionBoundaryOptions<K extends string, R> {
  readonly close?: ((world: Awaited<R>) => void | PromiseLike<void>) | undefined;
  readonly kind: K & ValidSpec<K>;
  readonly open: () => R;
}

export function mintRuntimeBoundary<K extends string, R extends PromiseLike<unknown>>(
  options: AsyncUnionBoundaryOptions<K, R>
): RuntimeBoundary<K, Awaited<R>>;
export function mintRuntimeBoundary<K extends string, W>(
  options: true extends IsThenable<W> ? AsyncUnionBoundaryOptions<K, W> : BoundaryOptions<K, W>
): true extends IsThenable<W> ? RuntimeBoundary<K, Awaited<W>> : RuntimeBoundary<K, W>;
export function mintRuntimeBoundary<W, K extends string>(
  options: BoundaryOptions<K, W>
): RuntimeBoundary<K, W>;
export function mintRuntimeBoundary<K extends string, R>(
  options: AsyncUnionBoundaryOptions<K, R>
): RuntimeBoundary<K, Awaited<R>>;
export function mintRuntimeBoundary<K extends string, R>(
  options: BoundaryOptions<K, Awaited<R>> | AsyncUnionBoundaryOptions<K, R>
): RuntimeBoundary<K, Awaited<R>> {
  if (typeof options.kind !== "string" || options.kind.trim().length === 0) {
    throw new TypeError("mintRuntimeBoundary() requires a non-empty kind");
  }
  if (typeof options.open !== "function") {
    throw new TypeError("mintRuntimeBoundary() requires an open() function");
  }
  if (options.close !== undefined && typeof options.close !== "function") {
    throw new TypeError("mintRuntimeBoundary() requires close to be a function when provided");
  }
  const token = Object.freeze({ kind: options.kind as K }) as RuntimeBoundary<K, Awaited<R>>;
  registerBoundary(token, {
    close: options.close,
    closing: undefined,
    open: options.open as () => Awaited<R> | PromiseLike<Awaited<R>>,
    span: undefined,
  });
  return token;
}

export type { RuntimeBoundary, ValidSpec } from "./types.js";
