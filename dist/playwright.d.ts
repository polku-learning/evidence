import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import type { SpecId } from "./index.js";
import type { Evidence, ExactWantBase, Immutable, NoExtraKeys, NonEmptySpec, RejectAnyRun, RejectNever, SyncOnly, ValidSpecArgs, WantBase, WantResult } from "./types.js";
type RawDomMatchers<T extends Locator | Page> = ReturnType<typeof PlaywrightModule.expect<T>>;
export type DomMatchers<T extends Locator | Page> = {
    [K in keyof RawDomMatchers<T> as RawDomMatchers<T>[K] extends (...args: never[]) => Promise<void> ? K : never]: RawDomMatchers<T>[K];
} & {
    readonly not: DomMatchers<T>;
};
export type DomExpect = <T extends Locator | Page>(target: T, messageOrOptions?: string | {
    readonly message?: string | undefined;
} | undefined) => DomMatchers<T>;
type OmittedTestInfoKeys = "duration" | "error" | "errors" | "expectedStatus" | "fail" | "fixme" | "fn" | "setTimeout" | "skip" | "slow" | "snapshotSuffix" | "status";
export type WalkTestInfo = Readonly<Omit<TestInfo, OmittedTestInfoKeys>>;
export interface WalkContext {
    readonly dom: DomExpect;
    readonly page: Page;
    readonly testInfo: WalkTestInfo;
}
type WalkBaseOptions<Spec extends string = SpecId> = {
    readonly caller?: Function | undefined;
    readonly name: string;
    readonly spec: NonEmptySpec<Spec>;
    readonly timeout?: number | undefined;
};
export type WalkOptions<R, E extends WantBase<R>, X = void, Spec extends string = SpecId> = ({
    readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
    readonly want: (x: X) => WantResult<R, E>;
} | {
    readonly cases?: never;
    readonly run: (ctx: WalkContext) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
    readonly want: () => WantResult<R, E>;
}) & WalkBaseOptions<Spec> & RejectNever<R, E> & RejectAnyRun<R>;
export type AsyncUnionWalkOptions<R, E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void, Spec extends string = SpecId> = ({
    readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
    readonly run: (ctx: WalkContext, x: X) => R & Evidence<Awaited<R>>;
    readonly want: (x: X) => WantResult<Awaited<R>, E>;
} | {
    readonly cases?: never;
    readonly run: (ctx: WalkContext) => R & Evidence<Awaited<R>>;
    readonly want: () => WantResult<Awaited<R>, E>;
}) & WalkBaseOptions<Spec> & RejectNever<Awaited<R>, E>;
export interface PlaywrightDialect<Spec extends string = SpecId> {
    walk<const R, const E extends WantBase<R>, X = void>(options: WalkOptions<R, E, X, Spec>): void;
    walk<const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(options: AsyncUnionWalkOptions<R, E, X, Spec>): void;
}
export declare function createPlaywrightDialect<Spec extends string = SpecId>(..._guard: ValidSpecArgs<Spec>): PlaywrightDialect<Spec>;
export declare function walk<const R, const E extends WantBase<R>, X = void>(options: WalkOptions<R, E, X, SpecId>): void;
export declare function walk<const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(options: AsyncUnionWalkOptions<R, E, X, SpecId>): void;
export type { Evidence, Immutable, NoExtraKeys, NonEmptySpec, SyncOnly, WantBase };
