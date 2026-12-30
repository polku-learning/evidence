import type { Immutable } from "../../../src/types.js";

declare const key: object;
declare const wm: Immutable<WeakMap<object, { count: number }>>;
const entry = wm.get(key);
if (entry) {
  entry.count = 2;
}
