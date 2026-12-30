import { arb, type Arb } from "./arb.js";
import type { AsyncUnionScenarioOptions, Evidence, ExactWantBase, Immutable, NoExtraKeys, NonBlankSpec, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly, ValidSpec, ValidSpecArgs, WantBase } from "./types.js";
export interface SpecRegistry {
}
export type SpecId = [NonBlankSpec<Extract<keyof SpecRegistry, string>>] extends [never] ? string : NonBlankSpec<Extract<keyof SpecRegistry, string>>;
export interface Dialect<Spec extends string = SpecId> {
    readonly arb: Arb;
    property<X, const R, const E extends WantBase<R>>(options: PropertyOptions<Spec, X, R, E>): void;
    scenario<W, const R, const E extends WantBase<R>, X = void>(options: ScenarioOptions<Spec, W, X, R, E>): void;
    scenario<W, const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(options: AsyncUnionScenarioOptions<Spec, W, X, R, E>): void;
}
export declare function createDialect<Spec extends string = SpecId>(..._guard: ValidSpecArgs<Spec>): Dialect<Spec>;
export declare function property<X, const R, const E extends WantBase<R>>(options: PropertyOptions<SpecId, X, R, E>): void;
export declare function scenario<W, const R, const E extends WantBase<R>, X = void>(options: ScenarioOptions<SpecId, W, X, R, E>): void;
export declare function scenario<W, const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(options: AsyncUnionScenarioOptions<SpecId, W, X, R, E>): void;
export { arb };
export type { Arbitrary } from "fast-check";
export type { Arb, AsyncUnionScenarioOptions, Evidence, Immutable, NoExtraKeys, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly, ValidSpec, ValidSpecArgs, WantBase, };
