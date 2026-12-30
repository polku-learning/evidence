import { property } from "../../../src/index.js";

interface Node {
  readonly value: number;
  readonly children: readonly Node[];
}

const make = (n: number): ReadonlySet<Node> =>
  new Set([{ value: n, children: [{ value: n + 1, children: [] }] }]);

const bad = (n: number) =>
  new Set([{ value: n, children: [{ value: n + 1, children: [], extra: 1 }] }]);

property({
  cases: [1, 2],
  name: "extra key in nested recursive ReadonlySet element",
  run: make,
  spec: ["neg.extra-recursive-set"],
  want: bad,
});
