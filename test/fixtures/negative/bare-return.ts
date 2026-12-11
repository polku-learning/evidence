import { property } from "../../../src/index.ts";

declare const call: (n: number) => { ok: true; value: number } | { ok: false };

property({
  cases: [1, 2],
  name: "bare return on failure",
  run: (x) => {
    const r = call(x);
    if (!r.ok) return;
    return { value: r.value };
  },
  spec: ["neg.1"],
  want: (x) => ({ value: x }),
});
