import type { Immutable } from "../../../src/index.js";

declare const bytes: Immutable<Uint8Array>;
bytes.forEach((_, i, arr) => {
  arr[i] = 0;
});
