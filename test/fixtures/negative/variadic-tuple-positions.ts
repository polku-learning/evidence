import type { WantBase } from "../../../src/index.js";
type Prefix = readonly [head: string, ...tail: number[]];
type Suffix = readonly [...head: number[], tail: string];
type Optional = readonly [head?: string, ...tail: number[]];

const wrongPrefix: WantBase<Prefix> = ["head", "wrong-rest"];
const wrongSuffix: WantBase<Suffix> = [1, 2];
const wrongOptional: WantBase<Optional> = ["head", "wrong-rest"];
void wrongPrefix; void wrongSuffix; void wrongOptional;
