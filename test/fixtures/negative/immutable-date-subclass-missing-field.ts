import { property } from "../../../src/index.js";

class TaggedDate extends Date {
  label = "term";
}

property({
  cases: [1, 2],
  name: "plain Date cannot satisfy TaggedDate extra field",
  run: (n) => ({ d: new TaggedDate(n) }),
  spec: ["neg.date-subclass-field"],
  want: (n) => ({ d: new Date(n) }),
});
