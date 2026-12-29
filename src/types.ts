import type { Arbitrary } from "fast-check";
import type { SpecId } from "./index.js";

export type NonEmptySpec<Spec extends string = SpecId> = readonly [Spec, ...Spec[]];

type Bad = undefined | void | null | boolean | symbol | Function;

type IsEmpty<T> = T extends readonly []
  ? true
  : T extends object
    ? {} extends T ? true : false
    : false;

export type Evidence<T> = [unknown] extends [T]
  ? never
  : [Extract<T, Bad>] extends [never]
    ? true extends IsEmpty<T> ? never : unknown
    : never;

export type Immutable<T> = T extends
  | string | number | boolean | bigint | symbol | null | undefined | Function
  | Date | RegExp | Uint8Array | ReadonlyMap<unknown, unknown> | ReadonlySet<unknown>
  ? T
  : T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;

export type SyncOnly<R> = [unknown] extends [R]
  ? never
  : [Extract<R, PromiseLike<unknown>>] extends [never] ? unknown : never;

declare const BOUNDARY_BRAND: unique symbol;
declare const BOUNDARY_WORLD: unique symbol;

export interface RuntimeBoundary<K extends string = string, W = unknown> {
  readonly [BOUNDARY_BRAND]: K;
  readonly [BOUNDARY_WORLD]?: () => W;
  readonly kind: K;
}

export type PropertyOptions<Spec extends string, X, R, E extends Immutable<R>> = (
  | { readonly arb: Arbitrary<X>; readonly cases?: never }
  | { readonly arb?: never; readonly cases: readonly [X, X, ...X[]] }
) & {
  readonly name: string;
  readonly run: (x: X) => R & Evidence<R> & SyncOnly<R>;
  readonly seed?: number | undefined;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
  readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
};

type ScenarioBaseOptions<Spec extends string, W> = {
  readonly boundary: RuntimeBoundary<string, W>;
  readonly name: string;
  readonly seed?: number | undefined;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
};

export type ScenarioOptions<Spec extends string, W, X, R, E extends Immutable<R>> = (
  | {
      readonly arb: Arbitrary<X>;
      readonly cases?: never;
      readonly run: (world: W, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [X, ...X[]];
      readonly run: (world: W, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
    }
  | {
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
      readonly want: () => E & Evidence<E> & SyncOnly<E>;
    }
) & ScenarioBaseOptions<Spec, W>;

export const validateHeader = (spec: readonly string[], name: string, kind: string): string => {
  if (!Array.isArray(spec) || spec.length === 0) throw new TypeError(`${kind}() requires a non-empty spec array`);
  const ids = spec.map((id) => {
    if (typeof id !== "string" || id.trim().length === 0) throw new TypeError(`${kind}() spec entries must be non-empty strings`);
    return id.trim();
  });
  if (typeof name !== "string" || name.trim().length === 0) throw new TypeError(`${kind}() requires a non-empty name`);
  return `[${ids.join(", ")}] ${name.trim()}`;
};
