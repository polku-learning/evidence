import { property } from "../../../src/index.js";

type LinkedNode = {
  readonly value: string;
  readonly next: LinkedNode | null;
};

const makeList = (s: string): LinkedNode => ({
  value: s,
  next: { value: `${s}!`, next: null },
});

const badList = (s: string) => ({
  value: s,
  next: { value: `${s}!`, next: null, extra: 123 },
});

property({
  cases: ["a", "b"],
  name: "extra key in nested recursive LinkedNode want value",
  run: (s) => makeList(s),
  spec: ["neg.extra-recursive-list"],
  want: (s) => badList(s),
});
