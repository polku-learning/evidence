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

type PrimitiveLeaf =
  | string | number | boolean | bigint | symbol | null | undefined | Function;

type URLSearchParamsMutatorKeys = "append" | "delete" | "set" | "sort";

type ReadonlyURLSearchParamsBase = Readonly<Omit<URLSearchParams, URLSearchParamsMutatorKeys | "forEach">>;

export interface ReadonlyURLSearchParams extends ReadonlyURLSearchParamsBase {
  forEach(
    callbackfn: (value: string, key: string, parent: ReadonlyURLSearchParams) => void,
    thisArg?: any,
  ): void;
}

type ReadonlyURLBase = {
  readonly [K in keyof URL]: K extends "searchParams" ? ReadonlyURLSearchParams : URL[K];
};

export interface ReadonlyURL extends ReadonlyURLBase {}

type DateMutatorKeys = Extract<keyof Date, `set${string}`>;

type ReadonlyDateBase = Readonly<Omit<Date, DateMutatorKeys>>;

export interface ReadonlyDate extends ReadonlyDateBase {}

type ReadonlyRegExpBase = Readonly<Omit<RegExp, "compile">>;

export interface ReadonlyRegExp extends ReadonlyRegExpBase {}

type ArrayBufferMutatorKeys = Extract<keyof ArrayBuffer, "resize" | "transfer" | "transferToFixedLength">;

type ReadonlyArrayBufferBase = Readonly<Omit<ArrayBuffer, ArrayBufferMutatorKeys>>;

export interface ReadonlyArrayBuffer extends ReadonlyArrayBufferBase {}

type SharedArrayBufferMutatorKeys = Extract<keyof SharedArrayBuffer, "grow">;

type ReadonlySharedArrayBufferBase = Readonly<Omit<SharedArrayBuffer, SharedArrayBufferMutatorKeys>>;

export interface ReadonlySharedArrayBuffer extends ReadonlySharedArrayBufferBase {}

type ReadonlyArrayBufferLike = ReadonlyArrayBuffer | ReadonlySharedArrayBuffer;

type DataViewMutatorKeys = Extract<keyof DataView, `set${string}`>;

type ReadonlyDataViewBase = {
  readonly [K in Exclude<keyof DataView, DataViewMutatorKeys>]: K extends "buffer"
    ? ReadonlyArrayBufferLike
    : DataView[K];
};

export interface ReadonlyDataView extends ReadonlyDataViewBase {}

type TypedArrayMutatorKeys = "copyWithin" | "fill" | "reverse" | "set" | "sort" | `setFrom${string}`;

type ReadonlyTypedArrayBase<T> = {
  readonly [K in Exclude<keyof T, TypedArrayMutatorKeys | "subarray">]: K extends "buffer"
    ? ReadonlyArrayBufferLike
    : T[K];
};

export interface ReadonlyInt8Array extends ReadonlyTypedArrayBase<Int8Array> {
  subarray(begin?: number, end?: number): ReadonlyInt8Array;
}

export interface ReadonlyUint8Array extends ReadonlyTypedArrayBase<Uint8Array> {
  subarray(begin?: number, end?: number): ReadonlyUint8Array;
}

export interface ReadonlyUint8ClampedArray extends ReadonlyTypedArrayBase<Uint8ClampedArray> {
  subarray(begin?: number, end?: number): ReadonlyUint8ClampedArray;
}

export interface ReadonlyInt16Array extends ReadonlyTypedArrayBase<Int16Array> {
  subarray(begin?: number, end?: number): ReadonlyInt16Array;
}

export interface ReadonlyUint16Array extends ReadonlyTypedArrayBase<Uint16Array> {
  subarray(begin?: number, end?: number): ReadonlyUint16Array;
}

export interface ReadonlyInt32Array extends ReadonlyTypedArrayBase<Int32Array> {
  subarray(begin?: number, end?: number): ReadonlyInt32Array;
}

export interface ReadonlyUint32Array extends ReadonlyTypedArrayBase<Uint32Array> {
  subarray(begin?: number, end?: number): ReadonlyUint32Array;
}

export interface ReadonlyFloat32Array extends ReadonlyTypedArrayBase<Float32Array> {
  subarray(begin?: number, end?: number): ReadonlyFloat32Array;
}

export interface ReadonlyFloat64Array extends ReadonlyTypedArrayBase<Float64Array> {
  subarray(begin?: number, end?: number): ReadonlyFloat64Array;
}

export interface ReadonlyBigInt64Array extends ReadonlyTypedArrayBase<BigInt64Array> {
  subarray(begin?: number, end?: number): ReadonlyBigInt64Array;
}

export interface ReadonlyBigUint64Array extends ReadonlyTypedArrayBase<BigUint64Array> {
  subarray(begin?: number, end?: number): ReadonlyBigUint64Array;
}

type BufferMutatorKeys = Extract<keyof Buffer, TypedArrayMutatorKeys | `write${string}` | `swap${string}`>;

type ReadonlyBufferBase = {
  readonly [K in Exclude<keyof Buffer, BufferMutatorKeys | "subarray">]: K extends "buffer"
    ? ReadonlyArrayBufferLike
    : Buffer[K];
};

export interface ReadonlyBuffer extends ReadonlyBufferBase {
  subarray(start?: number, end?: number): ReadonlyBuffer;
}

export interface ReadonlyWeakMap<K = WeakKey, V = unknown> {
  get(key: K): V | undefined;
  has(key: K): boolean;
  readonly [Symbol.toStringTag]: string;
}

export interface ReadonlyWeakSet<T = WeakKey> {
  has(value: T): boolean;
  readonly [Symbol.toStringTag]: string;
}

type ReadonlyTypedArray =
  | ReadonlyInt8Array
  | ReadonlyUint8Array
  | ReadonlyUint8ClampedArray
  | ReadonlyInt16Array
  | ReadonlyUint16Array
  | ReadonlyInt32Array
  | ReadonlyUint32Array
  | ReadonlyFloat32Array
  | ReadonlyFloat64Array
  | ReadonlyBigInt64Array
  | ReadonlyBigUint64Array;

type BuiltinLeaf =
  | ReadonlyURLSearchParams
  | ReadonlyURL
  | ReadonlyDate
  | ReadonlyRegExp
  | ReadonlyBuffer
  | ReadonlyTypedArray
  | ReadonlyDataView
  | ReadonlyArrayBuffer
  | ReadonlySharedArrayBuffer;

type ToReadonlyBuiltin<T> = T extends ReadonlyURLSearchParams
  ? ReadonlyURLSearchParams
  : T extends ReadonlyURL
    ? ReadonlyURL
    : T extends ReadonlyDate
      ? ReadonlyDate
      : T extends ReadonlyRegExp
        ? ReadonlyRegExp
        : T extends ReadonlyBuffer
          ? ReadonlyBuffer
          : T extends ReadonlyInt8Array
            ? ReadonlyInt8Array
            : T extends ReadonlyUint8Array
              ? ReadonlyUint8Array
              : T extends ReadonlyUint8ClampedArray
                ? ReadonlyUint8ClampedArray
                : T extends ReadonlyInt16Array
                  ? ReadonlyInt16Array
                  : T extends ReadonlyUint16Array
                    ? ReadonlyUint16Array
                    : T extends ReadonlyInt32Array
                      ? ReadonlyInt32Array
                      : T extends ReadonlyUint32Array
                        ? ReadonlyUint32Array
                        : T extends ReadonlyFloat32Array
                          ? ReadonlyFloat32Array
                          : T extends ReadonlyFloat64Array
                            ? ReadonlyFloat64Array
                            : T extends ReadonlyBigInt64Array
                              ? ReadonlyBigInt64Array
                              : T extends ReadonlyBigUint64Array
                                ? ReadonlyBigUint64Array
                                : T extends ReadonlyDataView
                                  ? ReadonlyDataView
                                  : T extends ReadonlyArrayBuffer
                                    ? ReadonlyArrayBuffer
                                    : T extends ReadonlySharedArrayBuffer
                                      ? ReadonlySharedArrayBuffer
                                      : never;

type Leaf = PrimitiveLeaf | BuiltinLeaf;

type IsLeaf<T> = [T] extends [Leaf]
  ? true
  : [T] extends [ReadonlyMap<infer _K, infer _V>]
    ? false
    : [T] extends [ReadonlySet<infer _V>]
      ? false
      : [T] extends [ReadonlyWeakMap<infer _K, infer _V>]
        ? true
        : [T] extends [ReadonlyWeakSet<infer _V>]
          ? true
          : false;

export type Immutable<T> = T extends PrimitiveLeaf
  ? T
  : T extends BuiltinLeaf
    ? ToReadonlyBuiltin<T>
    : T extends ReadonlyMap<infer K, infer V>
      ? ReadonlyMap<Immutable<K>, Immutable<V>>
      : T extends ReadonlySet<infer V>
        ? ReadonlySet<Immutable<V>>
        : T extends ReadonlyWeakMap<infer K, infer V>
          ? ReadonlyWeakMap<Immutable<K>, Immutable<V>>
          : T extends ReadonlyWeakSet<infer V>
            ? ReadonlyWeakSet<Immutable<V>>
            : T extends readonly (infer U)[]
              ? [U[]] extends [T]
                ? readonly Immutable<U>[]
                : [{ [K in keyof T]: T[K] }] extends [T]
                  ? { readonly [K in keyof T]: Immutable<T[K]> }
                  : T
              : T extends object
                ? [{ [K in keyof T]: T[K] }] extends [T]
                  ? { readonly [K in keyof T]: Immutable<T[K]> }
                  : T
                : T;

type WidenPrimitive<T> = T extends string
  ? ([keyof T] extends [keyof string] ? string : T)
  : T extends number
    ? ([keyof T] extends [keyof number] ? number : T)
    : T extends bigint
      ? ([keyof T] extends [keyof bigint] ? bigint : T)
      : T extends boolean
        ? ([keyof T] extends [keyof boolean] ? boolean : T)
        : T;

type WidenImmutable<T> = T extends PrimitiveLeaf
  ? WidenPrimitive<T>
  : T extends BuiltinLeaf
    ? ToReadonlyBuiltin<T>
    : T extends ReadonlyMap<infer K, infer V>
      ? ReadonlyMap<WidenImmutable<K>, WidenImmutable<V>>
      : T extends ReadonlySet<infer V>
        ? ReadonlySet<WidenImmutable<V>>
        : T extends ReadonlyWeakMap<infer K, infer V>
          ? ReadonlyWeakMap<WidenImmutable<K>, WidenImmutable<V>>
          : T extends ReadonlyWeakSet<infer V>
            ? ReadonlyWeakSet<WidenImmutable<V>>
            : T extends readonly (infer U)[]
              ? [U[]] extends [T]
                ? readonly WidenImmutable<U>[]
                : [{ [K in keyof T]: T[K] }] extends [T]
                  ? { readonly [K in keyof T]: WidenImmutable<T[K]> }
                  : T
              : T extends object
                ? [{ [K in keyof T]: T[K] }] extends [T]
                  ? { readonly [K in keyof T]: WidenImmutable<T[K]> }
                  : T
                : T;

export type WantBase<R> = WidenImmutable<R>;

type IsExactEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2)
    ? true
    : false;

type HasSeenPair<R, E, Seen> = Seen extends readonly [infer SR, infer SE]
  ? IsExactEqual<R, SR> extends true
    ? IsExactEqual<E, SE> extends true
      ? true
      : never
    : never
  : never;

type UnionToIntersection<U> =
  (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void
    ? I
    : never;

type TupleFailure<
  R extends readonly unknown[],
  E extends readonly unknown[],
  Seen,
> = {
  [K in keyof E]-?: K extends keyof R
    ? ([NoExtraKeysCheck<R[K], E[K], Seen>] extends [never] ? never : K)
    : K;
}[number];

type TupleMissingRequiredKeys<R extends readonly unknown[], E extends readonly unknown[]> = {
  [K in keyof R]-?: K extends keyof E
    ? never
    : {} extends Pick<R, K>
      ? never
      : K;
}[number];

type IsUnconstrainedObject<R> = [unknown] extends [R]
  ? true
  : [object] extends [R]
    ? ([keyof R] extends [never] ? true : false)
    : false;

type CheckArrayElement<R, E, Seen> = [NoExtraKeysCheck<R, E, Seen>] extends [never]
  ? never
  : NoExtraKeysCheck<R, E, Seen> extends readonly [infer F]
    ? [readonly F[]]
    : [never];

type CheckArrayPair<
  R,
  E extends readonly unknown[],
  Seen,
> = true extends IsUnconstrainedObject<R>
  ? never
  : R extends readonly unknown[]
    ? number extends E["length"]
      ? CheckArrayElement<R[number], E[number], Seen>
      : number extends R["length"]
        ? CheckArrayElement<R[number], E[number], Seen>
        : [TupleFailure<R, E, Seen>] extends [never]
          ? [TupleMissingRequiredKeys<R, E>] extends [never]
            ? never
            : [never]
          : [{ readonly [K in keyof E]: K extends keyof R ? NoExtraKeysImpl<R[K], E[K], Seen> : never }]
    : [never];

type CheckMapPair<R, EK, EV, Seen> = true extends IsUnconstrainedObject<R>
  ? never
  : R extends ReadonlyMap<infer RK, infer RV>
    ? [NoExtraKeysCheck<RK, EK, Seen> | NoExtraKeysCheck<RV, EV, Seen>] extends [never]
      ? never
      : [never]
    : [never];

type CheckSetPair<R, EV, Seen> = true extends IsUnconstrainedObject<R>
  ? never
  : R extends ReadonlySet<infer RV>
    ? [NoExtraKeysCheck<RV, EV, Seen>] extends [never]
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

type FailingObjectKeys<R, E, Seen, AllR = R> = {
  [K in keyof E]-?: K extends keyof R
    ? ([NoExtraKeysCheck<R[K], E[K], Seen>] extends [never] ? never : K)
    : {} extends Pick<E, K>
      ? ([Exclude<E[K], undefined>] extends [never]
          ? (K extends ObjectBranchKeys<AllR> ? never : K)
          : K)
      : K;
}[keyof E];

type MissingRequiredKeys<R, E> = {
  [K in keyof R]-?: {} extends Pick<R, K>
    ? never
    : K extends keyof E
      ? ({} extends Pick<E, K> ? K : never)
      : K;
}[keyof R];

type IsEmptyRecordShape<R> = [keyof R] extends [never]
  ? [R] extends [Record<string, unknown>] ? true : false
  : false;

type CheckObjectPair<R, E, Seen, AllR = R> = true extends IsEmptyRecordShape<R>
  ? [FailingObjectKeys<R, E, Seen, AllR>] extends [never]
    ? never
    : [{
        readonly [K in FailingObjectKeys<R, E, Seen, AllR>]: K extends keyof R
          ? NoExtraKeysImpl<R[K], E[K], Seen>
          : never;
      }]
  : true extends IsUnconstrainedObject<R>
    ? never
    : true extends IsLeaf<R>
      ? [never]
      : R extends readonly unknown[]
        ? [never]
        : R extends ReadonlyMap<infer _K, infer _V>
          ? [never]
          : R extends ReadonlySet<infer _V>
            ? [never]
            : R extends object
              ? [FailingObjectKeys<R, E, Seen, AllR>] extends [never]
                ? [MissingRequiredKeys<R, E>] extends [never]
                  ? never
                  : [never]
                : [{
                    readonly [K in FailingObjectKeys<R, E, Seen, AllR>]: K extends keyof R
                      ? NoExtraKeysImpl<R[K], E[K], Seen>
                      : never;
                  }]
              : [never];

type CheckSinglePair<R, E, Seen, AllR = R> = true extends IsExactEqual<R, E>
  ? never
  : true extends HasSeenPair<R, E, Seen>
    ? never
    : true extends IsLeaf<E>
      ? ([Extract<R, E> | Extract<E, R>] extends [never] ? [never] : never)
      : E extends readonly unknown[]
        ? CheckArrayPair<R, E, Seen | readonly [R, E]>
        : E extends ReadonlyMap<infer EK, infer EV>
          ? CheckMapPair<R, EK, EV, Seen | readonly [R, E]>
          : E extends ReadonlySet<infer EV>
            ? CheckSetPair<R, EV, Seen | readonly [R, E]>
            : E extends object
              ? [{ [K in keyof E]: E[K] }] extends [E]
                ? CheckObjectPair<R, E, Seen | readonly [R, E], AllR>
                : ([Extract<R, E> | Extract<E, R>] extends [never] ? [never] : CheckObjectPair<R, E, Seen | readonly [R, E], AllR>)
              : [never];

type HasValidMatch<R, E, Seen, AllR = R> = R extends unknown
  ? ([CheckSinglePair<R, E, Seen, AllR>] extends [never] ? true : never)
  : never;

type CheckAgainstUnionR<R, E, Seen, AllR = R> = [HasValidMatch<R, E, Seen, AllR>] extends [never]
  ? [R extends unknown ? (CheckSinglePair<R, E, Seen, AllR> extends readonly [infer F] ? F : never) : never]
  : never;

type NoExtraKeysCheck<R, E, Seen = never> = [unknown] extends [R]
  ? never
  : [E] extends [never]
    ? never
    : true extends IsExactEqual<R, E>
      ? never
      : true extends IsLeaf<E>
        ? CheckAgainstUnionR<R, E, Seen>
        : E extends unknown
          ? CheckAgainstUnionR<R, E, Seen>
          : never;

type HasNeverFailure<C> = C extends readonly [infer F]
  ? ([F] extends [never] ? true : never)
  : never;

type NoExtraKeysImpl<R, E, Seen = never> = [unknown] extends [R]
  ? unknown
  : [NoExtraKeysCheck<R, E, Seen>] extends [never]
    ? unknown
    : [HasNeverFailure<NoExtraKeysCheck<R, E, Seen>>] extends [never]
      ? UnionToIntersection<NoExtraKeysCheck<R, E, Seen> extends readonly [infer F] ? F : never>
      : never;

export type NoExtraKeys<R, E> = NoExtraKeysImpl<R, E>;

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

export type WantResult<Expected, E> =
  E & Evidence<E> & SyncOnly<E> & NoExtraKeys<NoInfer<Expected> extends infer U ? U : never, E>;

declare const BOUNDARY_BRAND: unique symbol;
declare const BOUNDARY_WORLD: unique symbol;
declare const SEED_REQUIRES_ARB: unique symbol;
declare const NO_INPUT: unique symbol;
declare const SINGLE_RUN_REQUIRES_NO_INPUT: unique symbol;

export type NoInput = typeof NO_INPUT;
type IsNoInput<X> = IsExactEqual<NoInfer<X>, NoInput>;
export type RequireNoInput<X> = true extends IsNoInput<X> ? unknown : { readonly [SINGLE_RUN_REQUIRES_NO_INPUT]: never };
export type WantArgs<X> = true extends IsNoInput<X> ? [] : [x: NoInfer<X>];

type SeedRequiresArb = { readonly [SEED_REQUIRES_ARB]: never };
type DisallowSeed<R> = [unknown] extends [R] ? number | undefined : SeedRequiresArb;

export interface RuntimeBoundary<K extends string = string, W = unknown> {
  readonly [BOUNDARY_BRAND]: K;
  readonly [BOUNDARY_WORLD]?: () => W;
  readonly kind: K;
}

export type PropertyOptions<Spec extends string, X, R, E extends WantBase<R>> = (
  | { readonly arb: Arbitrary<X>; readonly cases?: never; readonly seed?: number | undefined }
  | { readonly arb?: never; readonly cases: readonly [unknown, unknown, ...unknown[]] & readonly X[]; readonly seed?: DisallowSeed<NoInfer<R>> }
) & {
  readonly name: string;
  readonly run: (x: X) => R & Evidence<R> & SyncOnly<R>;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
  readonly want: (x: X) => WantResult<R, E>;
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
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (world: W, x: X) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
    }
  | ({
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
    } & RequireNoInput<X>)
) & {
  readonly want: (...args: WantArgs<X>) => WantResult<R, E>;
} & ScenarioBaseOptions<Spec, W> & RejectNever<R, E> & RejectAnyRun<R>;

export type AsyncUnionScenarioOptions<Spec extends string, W, X, R, E extends WantBase<Awaited<R>>> = (
  | {
      readonly arb: Arbitrary<X>;
      readonly cases?: never;
      readonly run: (world: W, x: X) => R & Evidence<Awaited<R>>;
      readonly seed?: number | undefined;
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (world: W, x: X) => R & Evidence<Awaited<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
    }
  | ({
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => R & Evidence<Awaited<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
    } & RequireNoInput<X>)
) & {
  readonly want: (...args: WantArgs<X>) => WantResult<Awaited<R>, E>;
} & ScenarioBaseOptions<Spec, W> & RejectNever<Awaited<R>, E>;

export const validateHeader = (spec: readonly string[], name: string, kind: string): string => {
  if (!Array.isArray(spec) || spec.length === 0) throw new TypeError(`${kind}() requires a non-empty spec array`);
  const ids = spec.map((id) => {
    if (typeof id !== "string" || id.trim().length === 0) throw new TypeError(`${kind}() spec entries must be non-empty strings`);
    return id.trim();
  });
  if (typeof name !== "string" || name.trim().length === 0) throw new TypeError(`${kind}() requires a non-empty name`);
  return `[${ids.join(", ")}] ${name.trim()}`;
};
