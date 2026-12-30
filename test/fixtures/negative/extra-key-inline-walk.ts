import { walk } from "../../../src/playwright.js";

walk({
  name: "inline extra key in walk want",
  run: async () => ({ path: "/home" }),
  spec: ["neg.extra-inline-walk"],
  want: () => ({ extra: "nope", path: "/home" }),
});
