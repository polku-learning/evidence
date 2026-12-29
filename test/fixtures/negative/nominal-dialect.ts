import { createDialect } from "../../../src/index.js";

class Money {
  readonly currency: string;
  private readonly cents: number;
  constructor(currency: string, cents: number) {
    this.currency = currency;
    this.cents = cents;
  }
}

const custom = createDialect<"neg.nominal.dialect">();

custom.property({
  cases: [100, 250],
  name: "rejects plain object for nominal class in createDialect",
  run: (x) => new Money("USD", x),
  spec: ["neg.nominal.dialect"],
  want: () => ({ currency: "USD" }),
});
