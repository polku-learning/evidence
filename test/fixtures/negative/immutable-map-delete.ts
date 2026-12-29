import type { Immutable } from "../../../src/types.js";

declare const map: Immutable<Map<string, { count: number }>>;
map.delete("a");
