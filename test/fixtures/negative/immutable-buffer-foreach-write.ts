import type { Immutable } from "../../../src/index.js";

declare const buf: Immutable<Buffer>;
buf.forEach((_, i, arr) => {
  arr[i] = 0;
});
