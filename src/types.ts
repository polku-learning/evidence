import type { Arbitrary } from "fast-check";
import type { SpecId } from "./index.js";

export type NonEmptySpec<Spec extends string = SpecId> = readonly [Spec, ...Spec[]];

type Bad = undefined | void | null | boolean | symbol | Function;

type IsEmpty<T> = T extends readonly unknown[]
  ? T extends readonly [unknown, ...unknown[]] | readonly [...unknown[], unknown]
    ? false
    : true
  : T extends object
    ? [{ [K in keyof T]: T[K] }] extends [T]
      ? {} extends Omit<T, symbol> ? true : false
      : false
    : false;

export type Evidence<T> = [T] extends [never]
  ? never
  : [unknown] extends [T]
    ? never
    : [Extract<T, Bad>] extends [never]
      ? true extends IsEmpty<T> ? never : unknown
      : never;

export type RejectNever<R, E> = ([R] extends [never] ? { readonly run: never } : unknown) &
  ([E] extends [never] ? { readonly want: never } : unknown);

export type Immutable<T> = T extends
  | string | number | boolean | bigint | symbol | null | undefined | Function
  | Date | RegExp | Uint8Array
  ? T
  : T extends ReadonlyMap<infer K, infer V>
    ? ReadonlyMap<Immutable<K>, Immutable<V>>
    : T extends ReadonlySet<infer V>
      ? ReadonlySet<Immutable<V>>
      : T extends object
        ? [{ [K in keyof T]: T[K] }] extends [T]
          ? { readonly [K in keyof T]: Immutable<T[K]> }
          : T
        : T;

type HasCallableThen<R> = R extends object
  ? "then" extends keyof R
    ? [unknown] extends [R["then"]]
      ? true
      : [Extract<R["then"], Function>] extends [never]
        ? false
        : true
    : false
  : false;

export type SyncOnly<R> = [unknown] extends [R]
  ? never
  : true extends HasCallableThen<R> ? never : unknown;

declare const BOUNDARY_BRAND: unique symbol;
declare const BOUNDARY_WORLD: unique symbol;

export interface RuntimeBoundary<K extends string = string, W = unknown> {
  readonly [BOUNDARY_BRAND]: K;
  readonly [BOUNDARY_WORLD]?: () => W;
  readonly kind: K;
}

export type PropertyOptions<Spec extends string, X, R, E extends Immutable<R>> = (
  | { readonly arb: Arbitrary<X>; readonly cases?: never; readonly seed?: number | undefined }
  | { readonly arb?: never; readonly cases: readonly [unknown, unknown, ...unknown[]] & readonly X[]; readonly seed?: never }
) & {
  readonly name: string;
  readonly run: (x: X) => R & Evidence<R> & SyncOnly<R>;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
  readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
} & RejectNever<R, E>;

type ScenarioBaseOptions<Spec extends string, W> = {
  readonly boundary: RuntimeBoundary<string, W>;
  readonly name: string;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
};

export type ScenarioOptions<Spec extends string, W, X, R, E extends Immutable<R>> = (
  | {
      readonly arb: Arbitrary<X>;
      readonly cases?: never;
      readonly run: (world: W, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
      readonly seed?: number | undefined;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (world: W, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
      readonly seed?: never;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
    }
  | {
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
      readonly seed?: never;
      readonly want: () => E & Evidence<E> & SyncOnly<E>;
    }
) & ScenarioBaseOptions<Spec, W> & RejectNever<R, E>;

export const validateHeader = (spec: readonly string[], name: string, kind: string): string => {
  if (!Array.isArray(spec) || spec.length === 0) throw new TypeError(`${kind}() requires a non-empty spec array`);
  const ids = spec.map((id) => {
    if (typeof id !== "string" || id.trim().length === 0) throw new TypeError(`${kind}() spec entries must be non-empty strings`);
    return id.trim();
  });
  if (typeof name !== "string" || name.trim().length === 0) throw new TypeError(`${kind}() requires a non-empty name`);
  return `[${ids.join(", ")}] ${name.trim()}`;
};
