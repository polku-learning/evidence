import { property } from "../../../src/index.js";

type Nest<T> = { next: T };

type DeepRun = Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<{ value: number }>>>>>>>>>>>>;
type DeepWant = Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<Nest<{ value: number; typo: number }>>>>>>>>>>>>;

const expected: DeepWant = {
  next: { next: { next: { next: { next: { next: { next: { next: { next: { next: { next: { next: { value: 1, typo: 1 } } } } } } } } } } } },
};

property({
  cases: [1, 2],
  name: "extra key at depth twelve in want",
  run: (): DeepRun => {
    const leaf = { value: 1 };
    return { next: { next: { next: { next: { next: { next: { next: { next: { next: { next: { next: { next: leaf } } } } } } } } } } } };
  },
  spec: ["neg.deep-nest-12"],
  want: () => expected,
});
