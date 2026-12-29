import type { Immutable } from "../../../src/types.ts";

declare const set: Immutable<Set<{ count: number }>>;
set.delete({ count: 1 });
