import type { Immutable } from "../../../src/types.js";

declare const wm: Immutable<WeakMap<object, { count: number }>>;
wm.set({}, { count: 1 });
