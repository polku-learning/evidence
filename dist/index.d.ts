import { arb } from "./arb.js";
import type { AsyncUnionScenarioOptions, Evidence, Immutable, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly } from "./types.js";
export interface SpecRegistry {
}
export type SpecId = keyof SpecRegistry extends never ? string : Extract<keyof SpecRegistry, string>;
export interface Dialect<Spec extends string = SpecId> {
    readonly arb: typeof arb;
    property<X, const R, const E extends Immutable<R>>(options: PropertyOptions<Spec, X, R, E>): void;
    scenario<W, const R, const E extends Immutable<R>, X = void>(options: ScenarioOptions<Spec, W, X, R, E>): void;
    scenario<W, const R, const E extends Immutable<Awaited<R>>, X = void>(options: AsyncUnionScenarioOptions<Spec, W, X, R, E>): void;
}
export declare function createDialect<Spec extends string = SpecId>(): Dialect<Spec>;
export declare function property<X, const R, const E extends Immutable<R>>(options: PropertyOptions<SpecId, X, R, E>): void;
export declare function scenario<W, const R, const E extends Immutable<R>, X = void>(options: ScenarioOptions<SpecId, W, X, R, E>): void;
export declare function scenario<W, const R, const E extends Immutable<Awaited<R>>, X = void>(options: AsyncUnionScenarioOptions<SpecId, W, X, R, E>): void;
export { arb };
export type { AsyncUnionScenarioOptions, Evidence, Immutable, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly, };
