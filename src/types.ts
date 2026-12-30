import type { Arbitrary } from "fast-check";
import type { SpecId } from "./index.js";

export type NonEmptySpec<Spec extends string = SpecId> = readonly [Spec, ...Spec[]];

type Whitespace =
  | " " | "\n" | "\r" | "\t" | "\f" | "\v"
  | "\u00A0" | "\u1680"
  | "\u2000" | "\u2001" | "\u2002" | "\u2003" | "\u2004" | "\u2005" | "\u2006" | "\u2007" | "\u2008" | "\u2009" | "\u200A"
  | "\u2028" | "\u2029" | "\u202F" | "\u205F" | "\u3000" | "\uFEFF";

type TrimWhitespace<S extends string> =
  S extends `${Whitespace}${infer Rest}`
    ? TrimWhitespace<Rest>
    : S extends `${infer Rest}${Whitespace}`
      ? TrimWhitespace<Rest>
      : S;

export type NonBlankSpec<S extends string> =
  [unknown] extends [S]
    ? never
    : S extends string
      ? string extends S
        ? S
        : "" extends TrimWhitespace<S> ? never : S
      : never;

export type ValidSpec<Spec extends string> =
  [Spec] extends [never]
    ? never
    : [unknown] extends [Spec]
      ? never
      : [Exclude<Spec, NonBlankSpec<Spec>>] extends [never]
        ? Spec
        : never;

export type ValidSpecArgs<Spec extends string> =
  [ValidSpec<Spec>] extends [never]
    ? [invalidSpec: never]
    : [];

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

export type RejectAnyRun<R> = 0 extends 1 & R ? { readonly run: never } : unknown;

type Leaf =
  | string | number | boolean | bigint | symbol | null | undefined | Function
  | Date | RegExp | Uint8Array;

type IsLeaf<T> = [T] extends [Leaf] ? true : false;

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

type IsUnion<T, Copy = T> = T extends unknown
  ? ([Copy] extends [T] ? false : true)
  : never;

type WidenPrimitive<T> = T extends string
  ? ([keyof T] extends [keyof string] ? string : T)
  : T extends number
    ? ([keyof T] extends [keyof number] ? number : T)
    : T extends bigint
      ? ([keyof T] extends [keyof bigint] ? bigint : T)
      : T extends boolean
        ? ([keyof T] extends [keyof boolean] ? boolean : T)
        : T;

type WidenImmutable<T> = T extends
  | string | number | boolean | bigint | symbol | null | undefined | Function
  | Date | RegExp | Uint8Array
  ? WidenPrimitive<T>
  : T extends ReadonlyMap<infer K, infer V>
    ? ReadonlyMap<WidenImmutable<K>, WidenImmutable<V>>
    : T extends ReadonlySet<infer V>
      ? ReadonlySet<WidenImmutable<V>>
      : T extends object
        ? [{ [K in keyof T]: T[K] }] extends [T]
          ? { readonly [K in keyof T]: WidenImmutable<T[K]> }
          : T
        : T;

export type WantBase<R> = true extends IsUnion<R> ? Immutable<R> : WidenImmutable<R>;

type UnionToIntersection<U> =
  (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void
    ? I
    : never;

type TupleFailure<R extends readonly unknown[], E extends readonly unknown[]> = {
  [K in keyof E]: K extends keyof R
    ? ([NoExtraKeysCheck<R[K], E[K]>] extends [never] ? never : K)
    : K;
}[number];

type CheckArrayElement<R, E> = [NoExtraKeysCheck<R, E>] extends [never]
  ? never
  : NoExtraKeysCheck<R, E> extends readonly [infer F]
    ? [readonly F[]]
    : [never];

type CheckArrayPair<R, E extends readonly unknown[]> = R extends readonly unknown[]
  ? number extends E["length"]
    ? CheckArrayElement<R[number], E[number]>
    : number extends R["length"]
      ? CheckArrayElement<R[number], E[number]>
      : [TupleFailure<R, E>] extends [never]
        ? never
        : [{ readonly [K in keyof E]: K extends keyof R ? NoExtraKeys<R[K], E[K]> : never }]
  : [never];

type CheckMapPair<R, EK, EV> = R extends ReadonlyMap<infer RK, infer RV>
  ? [NoExtraKeysCheck<RK, EK> | NoExtraKeysCheck<RV, EV>] extends [never]
    ? never
    : [never]
  : [never];

type CheckSetPair<R, EV> = R extends ReadonlySet<infer RV>
  ? [NoExtraKeysCheck<RV, EV>] extends [never]
    ? never
    : [never]
  : [never];

type ObjectBranchKeys<T> = T extends unknown
  ? true extends IsLeaf<T>
    ? never
    : T extends readonly unknown[]
      ? never
      : T extends ReadonlyMap<infer _K, infer _V>
        ? never
        : T extends ReadonlySet<infer _V>
          ? never
          : T extends object
            ? keyof T
            : never
  : never;

type FailingObjectKeys<R, E, AllR = R> = {
  [K in keyof E]-?: K extends keyof R
    ? ([NoExtraKeysCheck<R[K], E[K]>] extends [never] ? never : K)
    : {} extends Pick<E, K>
      ? ([Exclude<E[K], undefined>] extends [never]
          ? (K extends ObjectBranchKeys<AllR> ? never : K)
          : K)
      : K;
}[keyof E];

type CheckObjectPair<R, E, AllR = R> = true extends IsLeaf<R>
  ? [never]
  : R extends readonly unknown[]
    ? [never]
    : R extends ReadonlyMap<infer _K, infer _V>
      ? [never]
      : R extends ReadonlySet<infer _V>
        ? [never]
        : R extends object
          ? [keyof R] extends [never]
            ? [{}] extends [R]
              ? never
              : [FailingObjectKeys<R, E, AllR>] extends [never]
                ? never
                : [{
                    readonly [K in FailingObjectKeys<R, E, AllR>]: K extends keyof R
                      ? NoExtraKeys<R[K], E[K]>
                      : never;
                  }]
            : [FailingObjectKeys<R, E, AllR>] extends [never]
              ? never
              : [{
                  readonly [K in FailingObjectKeys<R, E, AllR>]: K extends keyof R
                    ? NoExtraKeys<R[K], E[K]>
                    : never;
                }]
          : [never];

type CheckSinglePair<R, E, AllR = R> = true extends IsLeaf<E>
  ? ([Extract<R, E> | Extract<E, R>] extends [never] ? [never] : never)
  : E extends readonly unknown[]
    ? CheckArrayPair<R, E>
    : E extends ReadonlyMap<infer EK, infer EV>
      ? CheckMapPair<R, EK, EV>
      : E extends ReadonlySet<infer EV>
        ? CheckSetPair<R, EV>
        : E extends object
          ? [{ [K in keyof E]: E[K] }] extends [E]
            ? CheckObjectPair<R, E, AllR>
            : ([Extract<R, E> | Extract<E, R>] extends [never] ? [never] : CheckObjectPair<R, E, AllR>)
          : [never];

type HasValidMatch<R, E, AllR = R> = R extends unknown
  ? ([CheckSinglePair<R, E, AllR>] extends [never] ? true : never)
  : never;

type CheckAgainstUnionR<R, E, AllR = R> = [HasValidMatch<R, E, AllR>] extends [never]
  ? [R extends unknown ? (CheckSinglePair<R, E, AllR> extends readonly [infer F] ? F : never) : never]
  : never;

type NoExtraKeysCheck<R, E> = [unknown] extends [R]
  ? never
  : [E] extends [never]
    ? never
    : true extends IsLeaf<E>
      ? CheckAgainstUnionR<R, E>
      : E extends unknown
        ? CheckAgainstUnionR<R, E>
        : never;

type HasNeverFailure<C> = C extends readonly [infer F]
  ? ([F] extends [never] ? true : never)
  : never;

export type NoExtraKeys<R, E> = [unknown] extends [R]
  ? unknown
  : [NoExtraKeysCheck<R, E>] extends [never]
    ? unknown
    : [HasNeverFailure<NoExtraKeysCheck<R, E>>] extends [never]
      ? UnionToIntersection<NoExtraKeysCheck<R, E> extends readonly [infer F] ? F : never>
      : never;

type HasCallableThen<R> = R extends object
  ? "then" extends keyof R
    ? [unknown] extends [R["then"]]
      ? true
      : [Function] extends [R["then"]]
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

export type PropertyOptions<Spec extends string, X, R, E extends WantBase<R>> = (
  | { readonly arb: Arbitrary<X>; readonly cases?: never; readonly seed?: number | undefined }
  | { readonly arb?: never; readonly cases: readonly [unknown, unknown, ...unknown[]] & readonly X[]; readonly seed?: never }
) & {
  readonly name: string;
  readonly run: (x: X) => R & Evidence<R> & SyncOnly<R>;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
  readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoInfer<NoExtraKeys<R, E>>;
} & RejectNever<R, E>;

type ScenarioBaseOptions<Spec extends string, W> = {
  readonly boundary: RuntimeBoundary<string, W>;
  readonly name: string;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
};

export type ScenarioOptions<Spec extends string, W, X, R, E extends WantBase<R>> = (
  | {
      readonly arb: Arbitrary<X>;
      readonly cases?: never;
      readonly run: (world: W, x: X) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: number | undefined;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoInfer<NoExtraKeys<R, E>>;
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (world: W, x: X) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: never;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoInfer<NoExtraKeys<R, E>>;
    }
  | {
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: never;
      readonly want: () => E & Evidence<E> & SyncOnly<E> & NoInfer<NoExtraKeys<R, E>>;
    }
) & ScenarioBaseOptions<Spec, W> & RejectNever<R, E> & RejectAnyRun<R>;

export type AsyncUnionScenarioOptions<Spec extends string, W, X, R, E extends Immutable<Awaited<R>>> = (
  | {
      readonly arb: Arbitrary<X>;
      readonly cases?: never;
      readonly run: (world: W, x: X) => R & Evidence<Awaited<R>>;
      readonly seed?: number | undefined;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoInfer<NoExtraKeys<Awaited<R>, E>>;
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (world: W, x: X) => R & Evidence<Awaited<R>>;
      readonly seed?: never;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoInfer<NoExtraKeys<Awaited<R>, E>>;
    }
  | {
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => R & Evidence<Awaited<R>>;
      readonly seed?: never;
      readonly want: () => E & Evidence<E> & SyncOnly<E> & NoInfer<NoExtraKeys<Awaited<R>, E>>;
    }
) & ScenarioBaseOptions<Spec, W> & RejectNever<Awaited<R>, E>;

export const validateHeader = (spec: readonly string[], name: string, kind: string): string => {
  if (!Array.isArray(spec) || spec.length === 0) throw new TypeError(`${kind}() requires a non-empty spec array`);
  const ids = spec.map((id) => {
    if (typeof id !== "string" || id.trim().length === 0) throw new TypeError(`${kind}() spec entries must be non-empty strings`);
    return id.trim();
  });
  if (typeof name !== "string" || name.trim().length === 0) throw new TypeError(`${kind}() requires a non-empty name`);
  return `[${ids.join(", ")}] ${name.trim()}`;
};
