import { arb, createDialect, property } from "../src/index.ts";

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
