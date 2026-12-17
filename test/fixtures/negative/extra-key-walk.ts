import { walk } from "../../../src/playwright.ts";

const expected = { path: "/home", extra: "nope" };

walk({
  name: "extra key via variable in walk want",
  run: async () => ({ path: "/home" }),
  spec: ["neg.extra-walk"],
  want: () => expected,
});
