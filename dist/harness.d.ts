import type { RuntimeBoundary } from "./types.ts";
export interface BoundaryOptions<K extends string, W> {
    readonly close?: (world: W) => void | Promise<void>;
    readonly kind: K;
    readonly open: () => W | Promise<W>;
}
export declare const mintRuntimeBoundary: <K extends string, W>(options: BoundaryOptions<K, W>) => RuntimeBoundary<K, W>;
export type { RuntimeBoundary } from "./types.ts";
