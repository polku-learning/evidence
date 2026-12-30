import { walk } from "../../../src/playwright.js";

walk({
  cases: [true, false],
  name: "extra key on mixed sync and async union in walk want",
  run: (_ctx, immediate) =>
    immediate
      ? { cached: true as const, url: "/home" as const }
      : Promise.resolve({ cached: false as const, title: "Home" as const }),
  spec: ["neg.extra-mixed-union-walk"],
  want: (immediate) =>
    immediate
      ? { cached: true, url: "/home" }
      : { cached: false, extra: "nope", title: "Home" },
});
