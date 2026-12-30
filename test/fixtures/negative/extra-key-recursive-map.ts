import { property } from "../../../src/index.js";

interface Node {
  readonly value: number;
  readonly children: readonly Node[];
}

const make = (n: number): ReadonlyMap<string, Node> =>
  new Map([["root", { value: n, children: [{ value: n + 1, children: [] }] }]]);

const bad = (n: number) =>
  new Map([["root", { value: n, children: [{ value: n + 1, children: [], extra: 1 }] }]]);

property({
  cases: [1, 2],
  name: "extra key in nested recursive ReadonlyMap value",
  run: make,
  spec: ["neg.extra-recursive-map"],
  want: bad,
});
