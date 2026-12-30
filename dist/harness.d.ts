import type { RuntimeBoundary, ValidSpec } from "./types.js";
export interface BoundaryOptions<K extends string, W> {
    readonly close?: ((world: Awaited<W>) => void | PromiseLike<void>) | undefined;
    readonly kind: K & ValidSpec<K>;
    readonly open: (signal: AbortSignal) => W | PromiseLike<NoInfer<W>>;
}
export interface AsyncUnionBoundaryOptions<K extends string, R> extends BoundaryOptions<K, R> {
    readonly open: (signal: AbortSignal) => R;
}
export declare function mintRuntimeBoundary<K extends string, W>(options: BoundaryOptions<K, W>): RuntimeBoundary<K, Awaited<W>>;
export type { RuntimeBoundary, ValidSpec } from "./types.js";
