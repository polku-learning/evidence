import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import type { SpecId } from "./index.js";
import type { Evidence, Immutable, SyncOnly } from "./types.js";
export type DomExpect = <T extends Locator | Page>(target: T, messageOrOptions?: string | {
    readonly message?: string | undefined;
} | undefined) => ReturnType<typeof PlaywrightModule.expect<T>>;
export interface WalkContext {
    readonly dom: DomExpect;
    readonly page: Page;
    readonly testInfo: TestInfo;
}
type WalkOptionsBase<E, X> = ({
    readonly cases: readonly [X, ...X[]];
} | {
    readonly cases?: never;
}) & {
    readonly name: string;
    readonly spec: readonly [SpecId, ...SpecId[]];
    readonly timeout?: number | undefined;
    readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
};
export type WalkOptions<R, E extends Immutable<R>, X = void> = WalkOptionsBase<E, X> & {
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
};
export type AsyncUnionWalkOptions<R, E extends Immutable<Awaited<R>>, X = void> = WalkOptionsBase<E, X> & {
    readonly run: (ctx: WalkContext, x: X) => R & Evidence<Awaited<R>>;
};
export declare function walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X>): void;
export declare function walk<const R, const E extends Immutable<Awaited<R>>, X = void>(options: AsyncUnionWalkOptions<R, E, X>): void;
export type { Evidence, Immutable, SyncOnly };
