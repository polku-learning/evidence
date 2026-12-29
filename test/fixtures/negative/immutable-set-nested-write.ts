import type { Immutable } from "../../../src/types.js";

declare const set: Immutable<Set<{ count: number }>>;
for (const entry of set) {
  entry.count = 2;
}
