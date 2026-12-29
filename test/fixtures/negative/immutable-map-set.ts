import type { Immutable } from "../../../src/types.ts";

declare const map: Immutable<Map<string, { count: number }>>;
map.set("a", { count: 1 });
