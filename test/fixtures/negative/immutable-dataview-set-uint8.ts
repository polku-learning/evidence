import type { Immutable } from "../../../src/types.js";

declare const view: Immutable<DataView>;
view.setUint8(0, 1);
