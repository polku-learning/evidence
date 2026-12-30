import { walk } from "../../../src/playwright.js";

walk({
  cases: [true, false],
  name: "extra key on branching Promise union in walk want",
  run: (_ctx, ok) =>
    ok
      ? Promise.resolve({ outcome: "ok" as const, title: "Home" as const })
      : Promise.resolve({ code: "NO_TITLE" as const, outcome: "err" as const }),
  spec: ["neg.extra-promise-union-walk"],
  want: (ok) =>
    ok
      ? { extra: "nope", outcome: "ok", title: "Home" }
      : { code: "NO_TITLE", outcome: "err" },
});
