import { arb, createDialect, property } from "../src/index.js";

type Ok<T> = { readonly ok: true; readonly value: T };
type Err<E> = { readonly ok: false; readonly error: E };
type Result<T, E> = Ok<T> | Err<E>;

const parsePositive = (n: number): Result<number, "non-positive"> =>
  n > 0 ? { ok: true, value: n } : { error: "non-positive", ok: false };

const doubleChecked = (n: number): Result<number, "too-large"> =>
  n <= 100 ? { ok: true, value: n * 2 } : { error: "too-large", ok: false };

const explodeOnNegative = (n: number): number => {
  if (n < 0) throw new RangeError("negative");
  return n * 3;
};

property({
  arb: arb.integer({ max: 1000, min: -1000 }),
  name: "addition is commutative with arb",
  run: (n) => ({ left: n + 7, right: 7 + n }),
  spec: ["evidence.prop.arb"],
  want: (n) => ({ left: n + 7, right: n + 7 }),
});

property({
  cases: [1, 5, 42],
  name: "result chaining returns early failure object cleanly",
  run: (n) => {
    const first = parsePositive(n);
    if (!first.ok) return { first, step: "first" };
    const second = doubleChecked(first.value);
    if (!second.ok) return { second, step: "second" };
    return { step: "done", value: second.value };
  },
  spec: ["evidence.prop.result-chain"],
  want: (n) => ({ step: "done", value: n * 2 }),
});

property({
  cases: [-5, -1, 0, 4],
  name: "captures thrown exceptions as tagged evidence",
  run: (n) => {
    try {
      return { outcome: "returned", value: explodeOnNegative(n) };
    } catch (err) {
      return {
        name: err instanceof Error ? err.name : "unknown",
        outcome: "threw",
      };
    }
  },
  spec: ["evidence.prop.throw"],
  want: (n) =>
    n < 0
      ? { name: "RangeError", outcome: "threw" }
      : { outcome: "returned", value: n * 3 },
});

property({
  cases: [
    ["a", "b"],
    ["x", "y"],
  ],
  name: "compares mutable mapped arrays against readonly literal arrays",
  run: (items) => ({
    mapped: items.map((s) => [s, s.toUpperCase()]),
  }),
  spec: ["evidence.prop.arrays"],
  want: (items) => ({
    mapped:
      items[0] === "a"
        ? [
            ["a", "A"],
            ["b", "B"],
          ]
        : [
            ["x", "X"],
            ["y", "Y"],
          ],
  }),
});

type CustomSpec = "custom.spec.1" | "custom.spec.2";
const custom = createDialect<CustomSpec>();

custom.property({
  cases: ["alpha", "beta", "gamma"],
  name: "enforces custom SpecId union",
  run: (word) => ({ length: word.length, upper: word.toUpperCase() }),
  spec: ["custom.spec.1"],
  want: (word) => ({
    length: word.length,
    upper: word === "alpha" ? "ALPHA" : word === "beta" ? "BETA" : "GAMMA",
  }),
});

declare const BRAND: unique symbol;
type BrandedCents = number & { readonly [BRAND]: "cents" };
const cents = (n: number): BrandedCents => n as BrandedCents;

property({
  cases: [100, 250],
  name: "preserves branded primitives without mapping their prototype methods",
  run: (n) => ({ amount: cents(n) }),
  spec: ["evidence.prop.branded"],
  want: (n) => ({ amount: cents(n) }),
});

property({
  cases: [{ row: { n: 1 } }, { row: { n: 3 } }],
  name: "want sees the original nested input after run changes its copy",
  run: (input) => ++input.row.n,
  spec: ["evidence.prop.cases"],
  want: (input) => input.row.n + 1,
});

property({
  arb: arb.set(arb.integer()),
  name: "arb.set yields Set instances with clone isolation between run and want",
  run: (values: Set<number>) => {
    const isSet = values instanceof Set;
    const before = values.size;
    values.clear();
    return {
      afterClear: values.size,
      before,
      isSet,
    };
  },
  spec: ["evidence.prop.arb.set"],
  want: (values: Set<number>) => ({
    afterClear: 0,
    before: values.size,
    isSet: true,
  }),
});

property({
  arb: arb.uniqueArray(arb.integer()),
  name: "arb.uniqueArray still yields Array instances",
  run: (values: number[]) => ({
    isArray: Array.isArray(values),
    length: values.length,
    uniqueCount: new Set(values).size,
  }),
  spec: ["evidence.prop.arb.unique-array"],
  want: (values: number[]) => ({
    isArray: true,
    length: values.length,
    uniqueCount: values.length,
  }),
});

property({
  cases: [1, 2],
  name: "accepts objects with a non-callable then string property",
  run: (n) => ({ then: `step-${n}`, value: n }),
  spec: ["evidence.prop.non-callable-then"],
  want: (n) => ({ then: `step-${n}`, value: n }),
});

const META = Symbol("meta");

property({
  cases: [1, 2],
  name: "accepts objects that pair a string key with a symbol key",
  run: (n) => ({ [META]: n, value: n }),
  spec: ["evidence.prop.string-and-symbol"],
  want: (n) => ({ [META]: n, value: n }),
});

const leadingTuple = (n: number): readonly [number, ...number[]] => [n, n + 1];
const trailingTuple = (n: number): [...number[], number] => [n, n + 2];
const wrappedItems = (n: number): { readonly items: number[] } => ({ items: n > 0 ? [n] : [] });

property({
  cases: [1, 2],
  name: "accepts fixed non-empty tuples as evidence",
  run: (n): [number, number] => [n, n * 2],
  spec: ["evidence.prop.tuples.fixed"],
  want: (n): readonly [number, number] => [n, n * 2],
});

property({
  cases: [1, 2],
  name: "accepts leading non-empty variadic tuples as evidence",
  run: (n) => leadingTuple(n),
  spec: ["evidence.prop.tuples.leading"],
  want: (n) => leadingTuple(n),
});

property({
  cases: [1, 2],
  name: "accepts trailing non-empty variadic tuples as evidence",
  run: (n) => trailingTuple(n),
  spec: ["evidence.prop.tuples.trailing"],
  want: (n) => trailingTuple(n),
});

property({
  cases: [0, 3],
  name: "accepts structured objects with array fields as evidence",
  run: (n) => wrappedItems(n),
  spec: ["evidence.prop.object-with-array"],
  want: (n) => wrappedItems(n),
});

const widerUnionHelper = (n: number): { readonly n: number; readonly status: "ok" | "err" } => ({
  n,
  status: "ok",
});

const widerStringHelper = (n: number): { readonly n: number; readonly status: string } => ({
  n,
  status: "ok",
});

property({
  cases: [1, 2],
  name: "accepts wider union helper return type in property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["evidence.prop.wider-union"],
  want: (n) => widerUnionHelper(n),
});

property({
  cases: [1, 2],
  name: "accepts wider string helper return type in property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["evidence.prop.wider-string"],
  want: (n) => widerStringHelper(n),
});

custom.property({
  cases: [1, 2],
  name: "accepts wider union helper return type in createDialect property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["custom.spec.2"],
  want: (n) => widerUnionHelper(n),
});

custom.property({
  cases: [1, 2],
  name: "accepts wider string helper return type in createDialect property want",
  run: (n) => ({ n, status: "ok" }),
  spec: ["custom.spec.2"],
  want: (n) => widerStringHelper(n),
});
