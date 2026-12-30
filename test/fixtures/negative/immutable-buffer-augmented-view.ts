import type { Immutable } from "../../../src/index.js";

declare const observed: Immutable<Buffer & { metadata: { label: string } }>;
observed.metadata.label = "changed";
observed.forEach((_byte, _i, array) => { array.metadata.label = "changed"; });
const first: string = observed.slice(0, 1).metadata.label;
const second: string = observed.subarray(0, 1).metadata.label;
void first; void second;
observed.slice(0, 1)[0] = 9;
observed.subarray(0, 1)[0] = 9;
declare const optional: Immutable<Buffer & { metadata?: { label: string } }>;
if (optional.metadata) optional.metadata.label = "changed";
