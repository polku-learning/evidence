import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import type { SpecId } from "./index.ts";
import type { Evidence, Immutable, SyncOnly } from "./types.ts";
type RawDomMatchers<T extends Locator | Page> = ReturnType<typeof PlaywrightModule.expect<T>>;
export type DomMatchers<T extends Locator | Page> = {
    [K in keyof RawDomMatchers<T> as RawDomMatchers<T>[K] extends (...args: never[]) => Promise<void> ? K : never]: RawDomMatchers<T>[K];
} & {
    readonly not: DomMatchers<T>;
};
export type DomExpect = <T extends Locator | Page>(target: T, messageOrOptions?: string | {
    readonly message?: string;
}) => DomMatchers<T>;
export interface WalkContext {
    readonly dom: DomExpect;
    readonly page: Page;
    readonly testInfo: TestInfo;
}
export type WalkOptions<R, E extends Immutable<R>, X = void> = ({
    readonly cases: readonly [X, ...X[]];
} | {
    readonly cases?: never;
}) & {
    readonly name: string;
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
    readonly spec: readonly [SpecId, ...SpecId[]];
    readonly timeout?: number;
    readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
};
export declare function walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X>): void;
export {};
