import type { RuntimeBoundary } from "./types.ts";
export interface BoundaryOptions<K extends string, R> {
    readonly close?: (world: Awaited<R>) => void | PromiseLike<void>;
    readonly kind: K;
    readonly open: () => R;
}
export declare const mintRuntimeBoundary: <K extends string, R>(options: BoundaryOptions<K, R>) => RuntimeBoundary<K, Awaited<R>>;
export type { RuntimeBoundary } from "./types.ts";
