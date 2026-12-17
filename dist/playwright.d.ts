import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import type { SpecId } from "./index.ts";
import type { Evidence, Immutable, SyncOnly } from "./types.ts";
export type DomExpect = <T extends Locator | Page>(target: T, messageOrOptions?: string | {
    readonly message?: string;
}) => ReturnType<typeof PlaywrightModule.expect<T>>;
export interface WalkContext {
    readonly dom: DomExpect;
    readonly page: Page;
    readonly testInfo: TestInfo;
}
type WalkBaseOptions = {
    readonly name: string;
    readonly spec: readonly [SpecId, ...SpecId[]];
    readonly timeout?: number;
};
export type WalkOptions<R, E extends Immutable<R>, X = void> = ({
    readonly cases: readonly [X, ...X[]];
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
    readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
} | {
    readonly cases?: never;
    readonly run: (ctx: WalkContext) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
    readonly want: () => E & Evidence<E> & SyncOnly<E>;
}) & WalkBaseOptions;
export declare function walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X>): void;
export {};
