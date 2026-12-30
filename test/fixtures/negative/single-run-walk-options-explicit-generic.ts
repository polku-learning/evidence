import type { WalkOptions } from "../../../src/playwright.js";

const opts: WalkOptions<{ n: number }, { n: number }, { id: number }> = {
  name: "explicit WalkOptions single-run cannot require want input",
  run: async () => ({ n: 1 }),
  spec: ["neg.single-run-walk-opts-explicit-x"],
  want: (x: { id: number }) => ({ n: x.id }),
};

void opts;
