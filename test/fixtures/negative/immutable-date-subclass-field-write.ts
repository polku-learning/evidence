import type { Immutable } from "../../../src/index.js";

class TaggedDate extends Date {
  label = "term";
}

declare const d: Immutable<TaggedDate>;
d.label = "other";
