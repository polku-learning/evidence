import { property } from "../../../src/index.ts";

class HashPrivateOnly {
  readonly #value: number;
  constructor(value: number) {
    this.#value = value;
  }
}

property({
  cases: [1, 2],
  name: "rejects plain object for #private-only nominal class",
  run: (x) => new HashPrivateOnly(x),
  spec: ["neg.nominal.hash-private"],
  want: (x) => ({ value: x }),
});
