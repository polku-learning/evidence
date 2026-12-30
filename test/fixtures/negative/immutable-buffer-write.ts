import type { Immutable } from "../../../src/types.js";

declare const buf: Immutable<Buffer>;
buf.write("abc");
