import type { Immutable } from "../../../src/types.js";

declare const map: Immutable<Map<string, { count: number }>>;
const entry = map.get("a");
if (entry) {
  entry.count = 2;
}
