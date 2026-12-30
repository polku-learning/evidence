import type { Arbitrary } from "fast-check";
import type { SpecId } from "./index.js";

export type NonEmptySpec<Spec extends string = SpecId> = readonly [Spec, ...Spec[]];

type Whitespace =
  | " " | "\n" | "\r" | "\t" | "\f" | "\v"
  | "\u00A0" | "\u1680"
  | "\u2000" | "\u2001" | "\u2002" | "\u2003" | "\u2004" | "\u2005" | "\u2006" | "\u2007" | "\u2008" | "\u2009" | "\u200A"
  | "\u2028" | "\u2029" | "\u202F" | "\u205F" | "\u3000" | "\uFEFF";

type StripWhitespace<S extends string> =
  string extends S
    ? string
    : S extends `${Whitespace}${infer Rest}`
      ? StripWhitespace<Rest>
      : S extends `${infer Rest}${Whitespace}`
        ? StripWhitespace<Rest>
        : S extends `${infer Before}${Whitespace}${infer After}`
          ? StripWhitespace<`${Before}${After}`>
          : S;

export type NonBlankSpec<S extends string> =
  [unknown] extends [S]
    ? never
    : S extends string
      ? string extends S
        ? S
        : "" extends StripWhitespace<S> ? never : S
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

type RegExpMutatorKeys = Extract<
  keyof RegExp,
  "compile" | "exec" | "test" | typeof Symbol.match | typeof Symbol.replace | typeof Symbol.search | typeof Symbol.split
>;

type ReadonlyRegExpBase = Readonly<Omit<RegExp, RegExpMutatorKeys>>;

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

type TypedArrayCallbackKeys =
  | "every"
  | "filter"
  | "find"
  | "findIndex"
  | "findLast"
  | "findLastIndex"
  | "forEach"
  | "map"
  | "reduce"
  | "reduceRight"
  | "some";

interface ReadonlyTypedArrayMethods<El, Self, Copy> {
  every(predicate: (value: El, index: number, array: Self) => unknown, thisArg?: any): boolean;
  filter(predicate: (value: El, index: number, array: Self) => any, thisArg?: any): Copy;
  find(predicate: (value: El, index: number, obj: Self) => boolean, thisArg?: any): El | undefined;
  findIndex(predicate: (value: El, index: number, obj: Self) => boolean, thisArg?: any): number;
  findLast(predicate: (value: El, index: number, array: Self) => unknown, thisArg?: any): El | undefined;
  findLastIndex(predicate: (value: El, index: number, array: Self) => unknown, thisArg?: any): number;
  forEach(callbackfn: (value: El, index: number, array: Self) => void, thisArg?: any): void;
  map(callbackfn: (value: El, index: number, array: Self) => El, thisArg?: any): Copy;
  reduce(callbackfn: (previousValue: El, currentValue: El, currentIndex: number, array: Self) => El): El;
  reduce(callbackfn: (previousValue: El, currentValue: El, currentIndex: number, array: Self) => El, initialValue: El): El;
  reduce<U>(callbackfn: (previousValue: U, currentValue: El, currentIndex: number, array: Self) => U, initialValue: U): U;
  reduceRight(callbackfn: (previousValue: El, currentValue: El, currentIndex: number, array: Self) => El): El;
  reduceRight(callbackfn: (previousValue: El, currentValue: El, currentIndex: number, array: Self) => El, initialValue: El): El;
  reduceRight<U>(callbackfn: (previousValue: U, currentValue: El, currentIndex: number, array: Self) => U, initialValue: U): U;
  some(predicate: (value: El, index: number, array: Self) => unknown, thisArg?: any): boolean;
  subarray(begin?: number, end?: number): Self;
}

type ReadonlyTypedArrayBase<T> = {
  readonly [K in Exclude<keyof T, TypedArrayMutatorKeys | TypedArrayCallbackKeys | "subarray">]: K extends "buffer"
    ? ReadonlyArrayBufferLike
    : T[K];
};

export interface ReadonlyInt8Array
  extends ReadonlyTypedArrayBase<Int8Array>, ReadonlyTypedArrayMethods<number, ReadonlyInt8Array, Int8Array> {}

export interface ReadonlyUint8Array
  extends ReadonlyTypedArrayBase<Uint8Array>, ReadonlyTypedArrayMethods<number, ReadonlyUint8Array, Uint8Array> {}

export interface ReadonlyUint8ClampedArray
  extends ReadonlyTypedArrayBase<Uint8ClampedArray>, ReadonlyTypedArrayMethods<number, ReadonlyUint8ClampedArray, Uint8ClampedArray> {}

export interface ReadonlyInt16Array
  extends ReadonlyTypedArrayBase<Int16Array>, ReadonlyTypedArrayMethods<number, ReadonlyInt16Array, Int16Array> {}

export interface ReadonlyUint16Array
  extends ReadonlyTypedArrayBase<Uint16Array>, ReadonlyTypedArrayMethods<number, ReadonlyUint16Array, Uint16Array> {}

export interface ReadonlyInt32Array
  extends ReadonlyTypedArrayBase<Int32Array>, ReadonlyTypedArrayMethods<number, ReadonlyInt32Array, Int32Array> {}

export interface ReadonlyUint32Array
  extends ReadonlyTypedArrayBase<Uint32Array>, ReadonlyTypedArrayMethods<number, ReadonlyUint32Array, Uint32Array> {}

export interface ReadonlyFloat32Array
  extends ReadonlyTypedArrayBase<Float32Array>, ReadonlyTypedArrayMethods<number, ReadonlyFloat32Array, Float32Array> {}

export interface ReadonlyFloat64Array
  extends ReadonlyTypedArrayBase<Float64Array>, ReadonlyTypedArrayMethods<number, ReadonlyFloat64Array, Float64Array> {}

export interface ReadonlyBigInt64Array
  extends ReadonlyTypedArrayBase<BigInt64Array>, ReadonlyTypedArrayMethods<bigint, ReadonlyBigInt64Array, BigInt64Array> {}

export interface ReadonlyBigUint64Array
  extends ReadonlyTypedArrayBase<BigUint64Array>, ReadonlyTypedArrayMethods<bigint, ReadonlyBigUint64Array, BigUint64Array> {}

declare const READONLY_BUFFER_BRAND: unique symbol;

export interface ReadonlyBufferLike {
  readonly BYTES_PER_ELEMENT: number;
  readonly byteLength: number;
  readonly byteOffset: number;
  readonly length: number;
  readonly [index: number]: number;
  readUInt8(offset?: number): number;
}

type BufferMutatorKeys<T> = Extract<keyof T, TypedArrayMutatorKeys | `write${string}` | `swap${string}`>;

type BufferSharedViewKeys = "slice" | "subarray";
type ReadonlyBufferSharedMethod<F> = F extends (...args: infer Args) => infer R
  ? (...args: Args) => ImmutableShape<R, false>
  : F;

export type ReadonlyBufferView<T, Widen extends boolean = false, PreserveNominal extends boolean = false> = {
  readonly [K in keyof T as K extends BufferMutatorKeys<T> | TypedArrayCallbackKeys | BufferSharedViewKeys ? never : K]: K extends "buffer"
    ? ReadonlyArrayBufferLike
    : ImmutableShape<T[K], PreserveNominal, Widen>;
} & Pick<ReadonlyTypedArrayMethods<number, ReadonlyBufferView<T, Widen, PreserveNominal>, Uint8Array>, Extract<keyof T, TypedArrayCallbackKeys>> & {
  readonly [K in keyof T as K extends BufferSharedViewKeys ? K : never]: ReadonlyBufferSharedMethod<T[K]>;
} & {
  readonly [READONLY_BUFFER_BRAND]?: never;
};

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
  | ReadonlyBufferLike
  | ReadonlyTypedArray
  | ReadonlyDataView
  | ReadonlyArrayBuffer
  | ReadonlySharedArrayBuffer;

type IsNominal<T> = [{ [K in keyof T]: T[K] }] extends [T] ? false : true;

type ReadonlyBuiltinSubclass<T, Base, ReadonlyBase, Widen extends boolean, PreserveNominal extends boolean> =
  PreserveNominal extends true
    ? IsNominal<T> extends true
      ? T
      : ReadonlyBuiltinFields<T, Base, ReadonlyBase, Widen, PreserveNominal>
    : ReadonlyBuiltinFields<T, Base, ReadonlyBase, Widen, PreserveNominal>;

type ReadonlyBuiltinFields<T, Base, ReadonlyBase, Widen extends boolean, PreserveNominal extends boolean> =
  ReadonlyBase & {
    readonly [K in keyof T as K extends keyof Base ? never : K]: ImmutableShape<T[K], PreserveNominal, Widen>;
  };

type ReadonlyCollection<T, Base, ReadonlyBase, Widen extends boolean, PreserveNominal extends boolean> =
  [Base] extends [T]
    ? [keyof T] extends [keyof Base]
      ? ReadonlyBase
      : ReadonlyBuiltinSubclass<T, Base, ReadonlyBase, Widen, PreserveNominal>
    : ReadonlyBuiltinSubclass<T, Base, ReadonlyBase, Widen, PreserveNominal>;

type ToReadonlyBuiltin<T, Widen extends boolean, PreserveNominal extends boolean> =
  T extends ReadonlyURLSearchParams
    ? URLSearchParams extends T ? ReadonlyURLSearchParams : ReadonlyBuiltinSubclass<T, URLSearchParams, ReadonlyURLSearchParams, Widen, PreserveNominal>
    : T extends ReadonlyURL
      ? URL extends T ? ReadonlyURL : ReadonlyBuiltinSubclass<T, URL, ReadonlyURL, Widen, PreserveNominal>
      : T extends ReadonlyDate
        ? Date extends T ? ReadonlyDate : ReadonlyBuiltinSubclass<T, Date, ReadonlyDate, Widen, PreserveNominal>
        : T extends ReadonlyRegExp
          ? RegExp extends T ? ReadonlyRegExp : ReadonlyBuiltinSubclass<T, RegExp, ReadonlyRegExp, Widen, PreserveNominal>
          : T extends ReadonlyBufferLike
            ? typeof READONLY_BUFFER_BRAND extends keyof T
              ? T
              : ReadonlyBufferView<T, Widen, PreserveNominal>
            : T extends ReadonlyInt8Array
              ? Int8Array extends T ? ReadonlyInt8Array : ReadonlyBuiltinSubclass<T, Int8Array, ReadonlyInt8Array, Widen, PreserveNominal>
              : T extends ReadonlyUint8Array
                ? Uint8Array extends T ? ReadonlyUint8Array : ReadonlyBuiltinSubclass<T, Uint8Array, ReadonlyUint8Array, Widen, PreserveNominal>
                : T extends ReadonlyUint8ClampedArray
                  ? Uint8ClampedArray extends T ? ReadonlyUint8ClampedArray : ReadonlyBuiltinSubclass<T, Uint8ClampedArray, ReadonlyUint8ClampedArray, Widen, PreserveNominal>
                  : T extends ReadonlyInt16Array
                    ? Int16Array extends T ? ReadonlyInt16Array : ReadonlyBuiltinSubclass<T, Int16Array, ReadonlyInt16Array, Widen, PreserveNominal>
                    : T extends ReadonlyUint16Array
                      ? Uint16Array extends T ? ReadonlyUint16Array : ReadonlyBuiltinSubclass<T, Uint16Array, ReadonlyUint16Array, Widen, PreserveNominal>
                      : T extends ReadonlyInt32Array
                        ? Int32Array extends T ? ReadonlyInt32Array : ReadonlyBuiltinSubclass<T, Int32Array, ReadonlyInt32Array, Widen, PreserveNominal>
                        : T extends ReadonlyUint32Array
                          ? Uint32Array extends T ? ReadonlyUint32Array : ReadonlyBuiltinSubclass<T, Uint32Array, ReadonlyUint32Array, Widen, PreserveNominal>
                          : T extends ReadonlyFloat32Array
                            ? Float32Array extends T ? ReadonlyFloat32Array : ReadonlyBuiltinSubclass<T, Float32Array, ReadonlyFloat32Array, Widen, PreserveNominal>
                            : T extends ReadonlyFloat64Array
                              ? Float64Array extends T ? ReadonlyFloat64Array : ReadonlyBuiltinSubclass<T, Float64Array, ReadonlyFloat64Array, Widen, PreserveNominal>
                              : T extends ReadonlyBigInt64Array
                                ? BigInt64Array extends T ? ReadonlyBigInt64Array : ReadonlyBuiltinSubclass<T, BigInt64Array, ReadonlyBigInt64Array, Widen, PreserveNominal>
                                : T extends ReadonlyBigUint64Array
                                  ? BigUint64Array extends T ? ReadonlyBigUint64Array : ReadonlyBuiltinSubclass<T, BigUint64Array, ReadonlyBigUint64Array, Widen, PreserveNominal>
                                  : T extends ReadonlyDataView
                                    ? DataView extends T ? ReadonlyDataView : ReadonlyBuiltinSubclass<T, DataView, ReadonlyDataView, Widen, PreserveNominal>
                                    : T extends ReadonlyArrayBuffer
                                      ? ArrayBuffer extends T ? ReadonlyArrayBuffer : ReadonlyBuiltinSubclass<T, ArrayBuffer, ReadonlyArrayBuffer, Widen, PreserveNominal>
                                      : T extends ReadonlySharedArrayBuffer
                                        ? SharedArrayBuffer extends T ? ReadonlySharedArrayBuffer : ReadonlyBuiltinSubclass<T, SharedArrayBuffer, ReadonlySharedArrayBuffer, Widen, PreserveNominal>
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

type IsTuple<T extends readonly unknown[]> = number extends T["length"]
  ? T extends readonly [unknown, ...unknown[]] | readonly [...unknown[], unknown]
    ? true
    : [Extract<keyof T, `${number}`>] extends [never] ? false : true
  : true;

type ImmutableShape<T, PreserveNominal extends boolean, Widen extends boolean = false> = T extends PrimitiveLeaf
  ? Widen extends true ? WidenPrimitive<T> : T
  : T extends BuiltinLeaf
    ? ToReadonlyBuiltin<T, Widen, PreserveNominal>
    : T extends ReadonlyMap<infer K, infer V>
      ? ReadonlyCollection<T, Map<K, V>, ReadonlyMap<ImmutableShape<K, PreserveNominal, Widen>, ImmutableShape<V, PreserveNominal, Widen>>, Widen, PreserveNominal>
      : T extends ReadonlySet<infer V>
        ? ReadonlyCollection<T, Set<V>, ReadonlySet<ImmutableShape<V, PreserveNominal, Widen>>, Widen, PreserveNominal>
        : T extends ReadonlyWeakMap<infer K, infer V>
          ? ReadonlyWeakMap<ImmutableShape<K, PreserveNominal, Widen>, ImmutableShape<V, PreserveNominal, Widen>>
          : T extends ReadonlyWeakSet<infer V>
            ? ReadonlyWeakSet<ImmutableShape<V, PreserveNominal, Widen>>
            : T extends readonly (infer U)[]
              ? true extends IsTuple<T>
                ? [{ [K in keyof T]: T[K] }] extends [T]
                  ? { readonly [K in keyof T]: ImmutableShape<T[K], PreserveNominal, Widen> }
                  : T
                : ReadonlyCollection<T, U[], readonly ImmutableShape<U, PreserveNominal, Widen>[], Widen, PreserveNominal>
              : T extends object
                ? [{ [K in keyof T]: T[K] }] extends [T]
                  ? { readonly [K in keyof T]: ImmutableShape<T[K], PreserveNominal, Widen> }
                  : T
                : T;

export type Immutable<T> = ImmutableShape<T, false>;
export type ExactWantBase<T> = ImmutableShape<T, true>;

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

type WidenImmutable<T> = ImmutableShape<T, true, true>;

export type WantBase<R> = true extends IsUnion<R> ? ExactWantBase<R> : WidenImmutable<R>;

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

type CollectionFields<T, BaseKeys extends PropertyKey> = Pick<T, Exclude<keyof T, BaseKeys>>;
type ArrayBaseKeys = keyof unknown[] | `${number}`;
// Compare the known positional elements of a variadic tuple before its open rest.
// A field permitted by a rest element is not thereby permitted at a fixed end.
type VariadicTupleFailures<R extends readonly unknown[], E extends readonly unknown[], Seen> =
  E extends readonly []
    ? never
    : "0" extends keyof R
      ? R extends readonly [unknown?, ...infer RT]
        ? "0" extends keyof E
          ? E extends readonly [unknown?, ...infer ET]
            ? NoExtraKeysCheck<R[0], E[0], Seen> | VariadicTupleFailures<RT, ET, Seen>
            : never
          : NoExtraKeysCheck<R[0], E[0], Seen> | NoExtraKeysCheck<RT[number], E[number], Seen>
        : never
      : R extends readonly [...infer RT, infer RL]
        ? E extends readonly [...infer ET, infer EL]
          ? NoExtraKeysCheck<RL, EL, Seen> | VariadicTupleFailures<RT, ET, Seen>
          : NoExtraKeysCheck<RL, E[number], Seen> | NoExtraKeysCheck<RT[number], E[number], Seen>
        : NoExtraKeysCheck<R[number], E[number], Seen>;

type CheckArrayPair<
  R,
  E extends readonly unknown[],
  Seen,
> = true extends IsUnconstrainedObject<R>
  ? never
  : R extends readonly unknown[]
    ? [NoExtraKeysCheck<CollectionFields<R, ArrayBaseKeys>, CollectionFields<E, ArrayBaseKeys>, Seen>] extends [never]
      ? number extends E["length"] | R["length"]
        ? true extends IsTuple<R>
          ? [VariadicTupleFailures<R, E, Seen>] extends [never] ? never : [never]
          : CheckArrayElement<R[number], E[number], Seen>
        : [TupleFailure<R, E, Seen>] extends [never]
          ? [TupleMissingRequiredKeys<R, E>] extends [never]
            ? never
            : [never]
          : [{ readonly [K in keyof E]: K extends keyof R ? NoExtraKeysImpl<R[K], E[K], Seen> : never }]
      : [never]
    : [never];

type CheckMapPair<R, E, EK, EV, Seen> = true extends IsUnconstrainedObject<R>
  ? never
  : R extends ReadonlyMap<infer RK, infer RV>
    ? [NoExtraKeysCheck<RK, EK, Seen> | NoExtraKeysCheck<RV, EV, Seen> | NoExtraKeysCheck<CollectionFields<R, keyof Map<unknown, unknown>>, CollectionFields<E, keyof Map<unknown, unknown>>, Seen>] extends [never]
      ? never
      : [never]
    : [never];

type CheckSetPair<R, E, EV, Seen> = true extends IsUnconstrainedObject<R>
  ? never
  : R extends ReadonlySet<infer RV>
    ? [NoExtraKeysCheck<RV, EV, Seen> | NoExtraKeysCheck<CollectionFields<R, keyof Set<unknown>>, CollectionFields<E, keyof Set<unknown>>, Seen>] extends [never]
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
                ? never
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
          ? CheckMapPair<R, E, EK, EV, Seen | readonly [R, E]>
          : E extends ReadonlySet<infer EV>
            ? CheckSetPair<R, E, EV, Seen | readonly [R, E]>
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

type SeedRequiresArb = { readonly [SEED_REQUIRES_ARB]: never };
type DisallowSeed<R> = [unknown] extends [R] ? number | undefined : SeedRequiresArb;

export interface RuntimeBoundary<K extends string = string, W = unknown> {
  readonly [BOUNDARY_BRAND]: K;
  readonly [BOUNDARY_WORLD]?: (world: W) => W;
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
      readonly run: (world: W, x: X, signal: AbortSignal) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: number | undefined;
      readonly want: (x: X) => WantResult<R, E>;
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (world: W, x: X, signal: AbortSignal) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
      readonly want: (x: X) => WantResult<R, E>;
    }
  | {
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
      readonly want: () => WantResult<R, E>;
    }
) & ScenarioBaseOptions<Spec, W> & RejectNever<R, E> & RejectAnyRun<R>;

export type AsyncUnionScenarioOptions<Spec extends string, W, X, R, E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>> = (
  | {
      readonly arb: Arbitrary<X>;
      readonly cases?: never;
      readonly run: (world: W, x: X, signal: AbortSignal) => R & Evidence<Awaited<R>>;
      readonly seed?: number | undefined;
      readonly want: (x: X) => WantResult<Awaited<R>, E>;
    }
  | {
      readonly arb?: never;
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (world: W, x: X, signal: AbortSignal) => R & Evidence<Awaited<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
      readonly want: (x: X) => WantResult<Awaited<R>, E>;
    }
  | {
      readonly arb?: never;
      readonly cases?: never;
      readonly run: (world: W) => R & Evidence<Awaited<R>>;
      readonly seed?: DisallowSeed<NoInfer<R>>;
      readonly want: () => WantResult<Awaited<R>, E>;
    }
) & ScenarioBaseOptions<Spec, W> & RejectNever<Awaited<R>, E>;

export const validateHeader = (spec: readonly string[], name: string, kind: string): string => {
  if (!Array.isArray(spec) || spec.length === 0) throw new TypeError(`${kind}() requires a non-empty spec array`);
  const ids: string[] = [];
  for (let i = 0; i < spec.length; i += 1) {
    const id = spec[i];
    if (typeof id !== "string" || id.trim().length === 0) throw new TypeError(`${kind}() spec entries must be non-empty strings`);
    ids.push(id.trim());
  }
  if (typeof name !== "string" || name.trim().length === 0) throw new TypeError(`${kind}() requires a non-empty name`);
  return `[${ids.join(", ")}] ${name.trim()}`;
};
