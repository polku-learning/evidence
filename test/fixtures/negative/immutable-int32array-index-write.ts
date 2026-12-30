import type { Immutable } from "../../../src/types.js";

declare const ints: Immutable<Int32Array>;
ints[0] = 42;
