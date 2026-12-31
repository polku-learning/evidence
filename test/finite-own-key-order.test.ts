import { sameFiniteInput } from "../src/compare.js";
import { property } from "../src/index.js";

const first = Symbol("first");
const second = Symbol("second");

const hidden = (reverse: boolean) =>
  Object.defineProperties(
    {},
    reverse ? { b: { value: 2 }, a: { value: 1 } } : { a: { value: 1 }, b: { value: 2 } }
  );

const cyclic = (reverse: boolean): { self?: unknown; value?: number } => {
  const object: { self?: unknown; value?: number } = {};
  if (reverse) {
    object.self = object;
    object.value = 1;
  } else {
    object.value = 1;
    object.self = object;
  }
  return object;
};

property({
  cases: [{ a: 1, b: 2 }, { b: 2, a: 1 }],
  name: "accepts finite inputs with different observable string key order",
  run: (value) => ({ keys: Object.keys(value) }),
  spec: ["evidence.property.finite-string-key-order"],
  want: (value) => ({ keys: Object.getOwnPropertyNames(value) }),
});

property({
  cases: [{ [first]: 1, [second]: 2 }, { [second]: 2, [first]: 1 }],
  name: "accepts finite inputs with different observable symbol key order",
  run: (value) => ({ keys: Reflect.ownKeys(value).map(String) }),
  spec: ["evidence.property.finite-symbol-key-order"],
  want: (value) => ({ keys: Object.getOwnPropertySymbols(value).map(String) }),
});

property({
  cases: [hidden(false), hidden(true)],
  name: "accepts finite inputs with different non-enumerable own key order",
  run: (value) => ({ keys: Reflect.ownKeys(value).map(String) }),
  spec: ["evidence.property.finite-hidden-key-order"],
  want: (value) => ({ keys: Object.getOwnPropertyNames(value) }),
});

property({
  cases: [cyclic(false), cyclic(true)],
  name: "accepts finite cyclic inputs differing only in own key order",
  run: (value) => ({ keys: Object.keys(value), self: value.self === value }),
  spec: ["evidence.property.finite-cyclic-key-order"],
  want: (value) => ({ keys: Object.getOwnPropertyNames(value), self: true }),
});

property({
  cases: [
    Object.assign(new Map([["x", 3]]), { a: 1, b: 2 }),
    Object.assign(new Map([["x", 3]]), { b: 2, a: 1 }),
  ],
  name: "accepts finite Maps with equal entries and different own key order",
  run: (value) => ({ keys: Reflect.ownKeys(value).map(String), entry: value.get("x") }),
  spec: ["evidence.property.finite-map-key-order"],
  want: (value) => ({ keys: Object.getOwnPropertyNames(value), entry: 3 }),
});

const duplicatePairs = {
  cyclic: [cyclic(false), cyclic(false)],
  hidden: [hidden(false), hidden(false)],
  integer: [{ 1: 1, 2: 2 }, { 2: 2, 1: 1 }],
  string: [{ a: 1, b: 2 }, { a: 1, b: 2 }],
  symbol: [{ [first]: 1, [second]: 2 }, { [first]: 1, [second]: 2 }],
} as const;

property({
  cases: ["cyclic", "hidden", "integer", "string", "symbol"] as const,
  name: "keeps duplicate detection when the actual own key sequence is equal",
  run: (kind) => {
    const [left, right] = duplicatePairs[kind];
    return { duplicate: sameFiniteInput(left, right) };
  },
  spec: ["evidence.property.finite-same-key-order"],
  want: () => ({ duplicate: true }),
});
