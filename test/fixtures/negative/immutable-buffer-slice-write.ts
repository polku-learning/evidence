import type { Immutable } from "../../../src/index.js";

declare const buf: Immutable<Buffer>;
buf.slice(0, 1)[0] = 1;
