import type { RuntimeBoundary } from "./types.js";
export interface BoundaryController<W = unknown> {
    abortController: AbortController | undefined;
    activeCount: number;
    readonly close: ((world: W) => void | PromiseLike<void>) | undefined;
    readonly open: () => W | PromiseLike<W>;
    opening: Promise<W> | undefined;
}
export declare const registerBoundary: <K extends string, W>(token: RuntimeBoundary<K, W>, ctrl: BoundaryController<W>) => void;
export declare const getController: <W>(boundary: RuntimeBoundary<string, W>, name: string) => BoundaryController<W>;
export declare const getBoundarySignal: <W>(ctrl: BoundaryController<W>) => AbortSignal;
export declare const acquireBoundary: <W>(ctrl: BoundaryController<W>) => Promise<W>;
export declare const enterBoundary: <W>(ctrl: BoundaryController<W>) => Promise<W>;
export declare const leaveBoundary: <W>(ctrl: BoundaryController<W>) => Promise<void>;
