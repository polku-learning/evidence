import * as fc from "fast-check";
import { arb, createDialect, property } from "../src/index.js";

type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : never;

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

const roleCases = [{ role: "admin" }, { role: "user" }] as const;
type RoleCase = { readonly role: "admin" } | { readonly role: "user" };

property({
  cases: roleCases,
  name: "accepts as const case table and infers readonly literal union",
  run: (x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return { role: x.role };
  },
  spec: ["evidence.prop.const-cases"],
  want: (x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return { role: x.role };
  },
});

custom.property({
  cases: roleCases,
  name: "accepts as const case table in createDialect().property",
  run: (x) => {
    const _check: AssertEqual<typeof x, RoleCase> = true;
    void _check;
    return { role: x.role };
  },
  spec: ["custom.spec.2"],
  want: (x) => ({ role: x.role }),
});

property({
  cases: [1, "a"],
  name: "accepts inline mixed literal tuple cases",
  run: (x) => {
    const _check: AssertEqual<typeof x, string | number> = true;
    void _check;
    return { tag: typeof x, text: String(x) };
  },
  spec: ["evidence.prop.mixed-cases"],
  want: (x) => ({
    tag: typeof x === "number" ? "number" : "string",
    text: String(x),
  }),
});

custom.property({
  cases: [1, "a"],
  name: "accepts inline mixed literal tuple cases in createDialect().property",
  run: (x) => {
    const _check: AssertEqual<typeof x, string | number> = true;
    void _check;
    return { text: String(x) };
  },
  spec: ["custom.spec.2"],
  want: (x) => ({ text: String(x) }),
});

property({
  cases: [{ kind: "a", a: 1 }, { kind: "b", b: "x" }],
  name: "accepts inline disjoint object cases",
  run: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
  spec: ["evidence.prop.disjoint-cases"],
  want: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
});

custom.property({
  cases: [{ kind: "a", a: 1 }, { kind: "b", b: "x" }],
  name: "accepts inline disjoint object cases in createDialect().property",
  run: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
  spec: ["custom.spec.2"],
  want: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
});

const mixedConstantArb = arb.constantFrom("a", 1);
const _mixedConstantArbCheck: AssertEqual<typeof mixedConstantArb, fc.Arbitrary<"a" | 1>> = true;
void _mixedConstantArbCheck;

property({
  cases: [42, 99],
  name: "samples heterogeneous values from arb.constantFrom",
  run: (seed) => {
    const samples = fc.sample(mixedConstantArb, { numRuns: 20, seed });
    return {
      allValid: samples.every((v) => v === "a" || v === 1),
      hasNumber: samples.includes(1),
      hasString: samples.includes("a"),
    };
  },
  spec: ["evidence.prop.constant-from"],
  want: () => ({
    allValid: true,
    hasNumber: true,
    hasString: true,
  }),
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
