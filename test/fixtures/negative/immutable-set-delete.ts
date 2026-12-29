import type { Immutable } from "../../../src/types.js";

declare const set: Immutable<Set<{ count: number }>>;
set.delete({ count: 1 });
