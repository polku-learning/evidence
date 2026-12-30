import { property } from "../../../src/index.js";

type Json =
  | string
  | number
  | boolean
  | null
  | readonly Json[]
  | { readonly [key: string]: Json };

const makePayload = (n: number): { readonly data: Json } => ({
  data: { a: n, b: [true, { c: "ok" }] },
});

const badPayload = (n: number) => ({
  data: { a: n, b: [true, { c: "ok" }] },
  extra: "unexpected",
});

property({
  cases: [1, 2],
  name: "extra key alongside recursive Json field in want",
  run: (n) => makePayload(n),
  spec: ["neg.extra-recursive-json"],
  want: (n) => badPayload(n),
});
