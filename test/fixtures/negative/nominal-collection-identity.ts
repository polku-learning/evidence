import { property } from "../../../src/index.js";
class NamedMap extends Map<number, string> { #stamp = 1; name = "book"; get stamp() { return this.#stamp; } }
class NamedSet extends Set<number> { #stamp = 1; name = "book"; get stamp() { return this.#stamp; } }

property({
  cases: [1, 2], name: "map nominal output",
  run: (n) => ({ rows: new NamedMap([[n, "x"]]) }),
  spec: ["neg.nominal-map"],
  want: (n) => ({ rows: new Map([[n, "x"]]) }),
});
property({
  cases: [1, 2], name: "set nominal output",
  run: (n) => ({ rows: new NamedSet([n]) }),
  spec: ["neg.nominal-set"],
  want: (n) => ({ rows: new Set([n]) }),
});

import type { AsyncUnionScenarioOptions, WantBase } from "../../../src/index.js";
import type { AsyncUnionWalkOptions } from "../../../src/playwright.js";
type Result = { kind: "map"; rows: NamedMap } | { kind: "set"; rows: NamedSet };
type Missing = { kind: "map"; rows: Map<number, string> } | { kind: "set"; rows: Set<number> };
const wrong: WantBase<Result> = { kind: "map", rows: new Map<number, string>() };
type WrongScenario = AsyncUnionScenarioOptions<"neg.collection", { ok: 1 }, void, Promise<Result>, Missing>;
type WrongWalk = AsyncUnionWalkOptions<Promise<Result>, Missing>;
void wrong;
