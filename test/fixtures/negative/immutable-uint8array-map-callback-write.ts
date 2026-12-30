import type { Immutable } from "../../../src/index.js";

declare const bytes: Immutable<Uint8Array>;
bytes.map((v, i, arr) => {
  arr[i] = 0;
  return v;
});
