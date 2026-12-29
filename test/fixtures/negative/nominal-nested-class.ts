import { property } from "../../../src/index.js";

class Money {
  readonly currency: string;
  private readonly cents: number;
  constructor(currency: string, cents: number) {
    this.currency = currency;
    this.cents = cents;
  }
}

property({
  cases: [100, 250],
  name: "rejects plain object for nested nominal class",
  run: (x) => ({ amount: new Money("USD", x), tags: ["a", "b"] }),
  spec: ["neg.nominal.nested"],
  want: () => ({ amount: { currency: "USD" }, tags: ["a", "b"] }),
});
