import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import type { SpecId } from "./index.js";
import type { Evidence, Immutable, NoExtraKeys, SyncOnly, WantBase } from "./types.js";
export type DomExpect = <T extends Locator | Page>(target: T, messageOrOptions?: string | {
    readonly message?: string | undefined;
} | undefined) => ReturnType<typeof PlaywrightModule.expect<T>>;
export interface WalkContext {
    readonly dom: DomExpect;
    readonly page: Page;
    readonly testInfo: TestInfo;
}
export type WalkOptions<R, E extends WantBase<R>, X = void> = ({
    readonly cases: readonly [X, ...X[]];
} | {
    readonly cases?: never;
}) & {
    readonly name: string;
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
    readonly spec: readonly [SpecId, ...SpecId[]];
    readonly timeout?: number | undefined;
    readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoExtraKeys<NoInfer<R>, E>;
};
export declare function walk<const R, const E extends WantBase<R>, X = void>(options: WalkOptions<R, E, X>): void;
export type { Evidence, Immutable, NoExtraKeys, SyncOnly, WantBase };
