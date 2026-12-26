import { property } from "../../../src/index.ts";

class PrivateOnly {
  private readonly value: number;
  constructor(value: number) {
    this.value = value;
  }
}

property({
  cases: [1, 2],
  name: "rejects plain object for private-only nominal class",
  run: (x) => new PrivateOnly(x),
  spec: ["neg.nominal.private-only"],
  want: (x) => ({ value: x }),
});
