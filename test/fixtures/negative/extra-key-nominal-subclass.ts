import { property } from "../../../src/index.js";

class BaseMoney {
  readonly currency: string;
  private readonly cents: number;
  constructor(currency: string, cents: number) {
    this.currency = currency;
    this.cents = cents;
  }
}

class TaggedMoney extends BaseMoney {
  readonly tag: string;
  constructor(currency: string, cents: number, tag: string) {
    super(currency, cents);
    this.tag = tag;
  }
}

property({
  cases: [100, 250],
  name: "nominal subclass with extra public field in property want",
  run: (x) => new BaseMoney("USD", x),
  spec: ["neg.extra-nominal-subclass"],
  want: (x) => new TaggedMoney("USD", x, "promo"),
});
