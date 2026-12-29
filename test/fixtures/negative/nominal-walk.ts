import { walk } from "../../../src/playwright.js";

class Money {
  readonly currency: string;
  private readonly cents: number;
  constructor(currency: string, cents: number) {
    this.currency = currency;
    this.cents = cents;
  }
}

walk({
  name: "rejects plain object for nominal class in walk",
  run: async () => new Money("USD", 100),
  spec: ["neg.nominal.walk"],
  want: () => ({ currency: "USD" }),
});
