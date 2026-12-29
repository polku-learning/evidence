import { property } from "../../../src/index.js";

class ProtectedOnly {
  protected readonly value: number;
  constructor(value: number) {
    this.value = value;
  }
}

property({
  cases: [1, 2],
  name: "rejects plain object for protected-only nominal class",
  run: (x) => new ProtectedOnly(x),
  spec: ["neg.nominal.protected-only"],
  want: (x) => ({ value: x }),
});
