import type { RuntimeBoundary, ValidSpec } from "./types.js";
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
export declare function mintRuntimeBoundary<K extends string, W>(options: BoundaryOptions<K, W>): RuntimeBoundary<K, W>;
export declare function mintRuntimeBoundary<K extends string, R>(options: AsyncUnionBoundaryOptions<K, R>): RuntimeBoundary<K, Awaited<R>>;
export type { RuntimeBoundary, ValidSpec } from "./types.js";
