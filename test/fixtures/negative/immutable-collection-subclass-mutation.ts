import type { Immutable } from "../../../src/index.js";
class NamedMap extends Map<number, { count: number }> { #stamp = 1; name = "book"; get stamp() { return this.#stamp; } }
class NamedSet extends Set<number> { #stamp = 1; name = "book"; get stamp() { return this.#stamp; } }
class NamedRows extends Array<number> { #stamp = 1; name = "book"; get stamp() { return this.#stamp; } }
class TaggedRows extends Array<number> { title = "row"; }
declare const map: Immutable<NamedMap>;
declare const set: Immutable<NamedSet>;
declare const rows: Immutable<NamedRows>;
declare const tagged: Immutable<TaggedRows>;
map.set(1, { count: 1 });
map.name = "other";
const value = map.get(1);
if (value) value.count = 2;
set.add(1);
set.name = "other";
rows.push(1);
rows[0] = 3;
rows.name = "other";
tagged.push(3);
const mutable: TaggedRows = tagged;
void mutable;
