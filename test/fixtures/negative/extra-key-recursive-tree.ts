import { property } from "../../../src/index.js";

interface Tree {
  readonly value: number;
  readonly children: readonly Tree[];
}

const makeTree = (n: number): Tree => ({
  value: n,
  children: [{ value: n + 1, children: [] }],
});

const badTree = (n: number) => ({
  value: n,
  children: [{ value: n + 1, children: [], extra: "unexpected" }],
});

property({
  cases: [1, 2],
  name: "extra key in nested recursive Tree want value",
  run: (n) => makeTree(n),
  spec: ["neg.extra-recursive-tree"],
  want: (n) => badTree(n),
});
