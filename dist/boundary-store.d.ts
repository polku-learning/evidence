import type { RuntimeBoundary } from "./types.js";
export interface BoundarySpan<W = unknown> {
    readonly abortController: AbortController;
    activeCount: number;
    abandoned: boolean;
    closeRequested: boolean;
    readonly opening: Promise<W>;
    state: "opening" | "queued" | "rejected" | "resolved";
}
export interface BoundaryLease<W = unknown> {
    readonly abortController: AbortController;
    readonly ready: Promise<W>;
    released: boolean;
    readonly signal: AbortSignal;
    readonly span: BoundarySpan<W>;
}
export interface BoundaryController<W = unknown> {
    readonly close: ((world: W) => void | PromiseLike<void>) | undefined;
    closing: Promise<void> | undefined;
    readonly closingBarriers: Set<Promise<void>>;
    readonly open: (signal: AbortSignal) => W | PromiseLike<W>;
    span: BoundarySpan<W> | undefined;
}
export declare const registerBoundary: <K extends string, W>(token: RuntimeBoundary<K, W>, ctrl: BoundaryController<W>) => void;
export declare const getController: <W>(boundary: RuntimeBoundary<string, W>, name: string) => BoundaryController<W>;
export declare const acquireBoundary: <W>(ctrl: BoundaryController<W>) => Promise<W>;
export declare const enterBoundary: <W>(ctrl: BoundaryController<W>) => BoundaryLease<W>;
export declare const leaveBoundary: <W>(ctrl: BoundaryController<W>, lease: BoundaryLease<W>) => Promise<void>;
