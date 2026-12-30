import type { Immutable } from "../../../src/index.js";

declare const bytes: Immutable<Uint8Array>;
bytes.subarray(0, 1)[0] = 1;
