import { mintRuntimeBoundary } from "../../../src/harness.js";
import { scenario } from "../../../src/index.js";

class Money {
  readonly currency: string;
  private readonly cents: number;
  constructor(currency: string, cents: number) {
    this.currency = currency;
    this.cents = cents;
  }
}

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

scenario({
  boundary: b,
  name: "rejects plain object for nominal class in scenario",
  run: async () => new Money("USD", 100),
  spec: ["neg.nominal.scenario"],
  want: () => ({ currency: "USD" }),
});
