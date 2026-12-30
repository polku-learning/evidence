import { property } from "../../../src/index.js";

type Outcome =
  | { readonly kind: "ok"; readonly value: number }
  | { readonly kind: "err"; readonly message: string };

const expected: { readonly kind: "ok"; readonly value: number; readonly bogus?: undefined } = {
  kind: "ok",
  value: 1,
};

property({
  cases: [0, 1],
  name: "invented optional undefined key absent from every branch of union",
  run: (x): Outcome => (x > 0 ? { kind: "ok", value: x } : { kind: "err", message: "zero" }),
  spec: ["neg.extra-optional-undefined-union"],
  want: () => expected,
});
