import type { Arbitrary } from "fast-check";

export interface SpecRegistry {}

export type SpecId = keyof SpecRegistry extends never
  ? string
  : Extract<keyof SpecRegistry, string>;

export type NonEmptySpec<Spec extends string = SpecId> = readonly [Spec, ...Spec[]];

type Bad = undefined | void | null | boolean | symbol | ((...args: never[]) => unknown);
type IsEmpty<T> = T extends readonly [] ? true : T extends object ? (keyof T extends never ? true : false) : false;

export type Evidence<T> = [Extract<T, Bad>] extends [never]
  ? true extends IsEmpty<T> ? never : unknown
  : never;

export type Immutable<T> = T extends
  | string | number | boolean | bigint | symbol | null | undefined
  | Date | RegExp | Uint8Array | ReadonlyMap<unknown, unknown> | ReadonlySet<unknown>
  ? T
  : T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;

export type SyncOnly<R> = [Extract<R, PromiseLike<unknown>>] extends [never] ? unknown : never;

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
  readonly numRuns?: number;
  readonly run: (x: X) => R & Evidence<R> & SyncOnly<R>;
  readonly seed?: number;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number;
  readonly want: (x: X) => E & Evidence<E>;
};

export type ScenarioOptions<Spec extends string, W, X, R, E extends Immutable<R>> = (
  | { readonly arb: Arbitrary<X>; readonly cases?: never }
  | { readonly arb?: never; readonly cases: readonly [X, ...X[]] }
  | { readonly arb?: never; readonly cases?: never }
) & {
  readonly boundary: RuntimeBoundary<string, W>;
  readonly name: string;
  readonly numRuns?: number;
  readonly run: (world: W, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
  readonly seed?: number;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number;
  readonly want: (x: X) => E & Evidence<E>;
};

export const validateHeader = (spec: readonly string[], name: string, kind: string): string => {
  if (!Array.isArray(spec) || spec.length === 0) throw new TypeError(`${kind}() requires a non-empty spec array`);
  const ids = spec.map((id) => {
    if (typeof id !== "string" || id.trim().length === 0) throw new TypeError(`${kind}() spec entries must be non-empty strings`);
    return id.trim();
  });
  if (typeof name !== "string" || name.trim().length === 0) throw new TypeError(`${kind}() requires a non-empty name`);
  return `[${ids.join(", ")}] ${name.trim()}`;
};
