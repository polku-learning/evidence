import { property } from "../../../src/index.ts";

declare const call: (n: number) => { ok: true; value: number } | { ok: false };

property({
  cases: [1, 2],
  name: "if without else",
  run: (x) => {
    const r = call(x);
    if (r.ok) {
      return { value: r.value };
    }
  },
  spec: ["neg.2"],
  want: (x) => ({ value: x }),
});
