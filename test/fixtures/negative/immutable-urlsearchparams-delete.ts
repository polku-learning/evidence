import type { Immutable } from "../../../src/types.js";

declare const params: Immutable<URLSearchParams>;
params.delete("a");
