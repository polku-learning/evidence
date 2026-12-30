import { walk } from "../../../src/playwright.js";

const expected = { path: "/home", extra: "nope" } as const;

walk({
  name: "extra key via variable in walk want",
  run: async () => ({ path: "/home" }),
  spec: ["neg.extra-walk"],
  want: () => expected,
});
