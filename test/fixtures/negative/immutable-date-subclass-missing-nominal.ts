import { property } from "../../../src/index.js";

class NamedDate extends Date {
  readonly name = "term";
  #stamp = 0;

  get stamp(): number {
    return this.#stamp;
  }
}

property({
  cases: [1, 2],
  name: "plain Date cannot satisfy NamedDate nominal subclass",
  run: (n) => ({ d: new NamedDate(n) }),
  spec: ["neg.date-subclass-nominal"],
  want: (n) => ({ d: new Date(n) }),
});
