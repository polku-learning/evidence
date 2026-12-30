import type { Immutable } from "../../../src/types.js";

declare const url: Immutable<URL>;
url.searchParams.set("a", "1");
