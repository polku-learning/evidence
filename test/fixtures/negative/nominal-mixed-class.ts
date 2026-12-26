import { property } from "../../../src/index.ts";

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
  name: "rejects plain object matching public fields of mixed nominal class",
  run: (x) => new Money("USD", x),
  spec: ["neg.nominal.mixed"],
  want: () => ({ currency: "USD" }),
});
