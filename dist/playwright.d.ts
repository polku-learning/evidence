import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import type { SpecId } from "./index.js";
import type { Evidence, Immutable, NonEmptySpec, RejectNever, SyncOnly, ValidSpecArgs } from "./types.js";
type RawDomMatchers<T extends Locator | Page> = ReturnType<typeof PlaywrightModule.expect<T>>;
export type DomMatchers<T extends Locator | Page> = {
    [K in keyof RawDomMatchers<T> as RawDomMatchers<T>[K] extends (...args: never[]) => Promise<void> ? K : never]: RawDomMatchers<T>[K];
} & {
    readonly not: DomMatchers<T>;
};
export type DomExpect = <T extends Locator | Page>(target: T, messageOrOptions?: string | {
    readonly message?: string | undefined;
} | undefined) => DomMatchers<T>;
export interface WalkContext {
    readonly dom: DomExpect;
    readonly page: Page;
    readonly testInfo: TestInfo;
}
export type WalkOptions<R, E extends Immutable<R>, X = void, Spec extends string = SpecId> = ({
    readonly cases: readonly [X, ...X[]];
} | {
    readonly cases?: never;
}) & {
    readonly name: string;
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
    readonly spec: NonEmptySpec<Spec>;
    readonly timeout?: number | undefined;
    readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
} & RejectNever<R, E>;
export interface PlaywrightDialect<Spec extends string = SpecId> {
    walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X, Spec>): void;
}
export declare function createPlaywrightDialect<Spec extends string = SpecId>(..._guard: ValidSpecArgs<Spec>): PlaywrightDialect<Spec>;
export declare function walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X, SpecId>): void;
export type { Evidence, Immutable, SyncOnly };
