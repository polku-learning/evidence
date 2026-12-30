import type { Immutable } from "../../../src/index.js";

class NamedDate extends Date {
  #marker = 0;
  label = "term";
  get marker() { return this.#marker; }
}
class NamedRegExp extends RegExp {
  #marker = 0;
  get marker() { return this.#marker; }
}
class NamedBytes extends Uint8Array {
  #marker = 0;
  get marker() { return this.#marker; }
}
class NamedURL extends URL {
  #marker = 0;
  get marker() { return this.#marker; }
}

declare const date: Immutable<NamedDate>;
declare const regex: Immutable<NamedRegExp>;
declare const bytes: Immutable<NamedBytes>;
declare const url: Immutable<NamedURL>;
date.setTime(12);
date.label = "changed";
regex.lastIndex = 2;
regex.test("sample");
bytes[0] = 1;
bytes.fill(1);
bytes.forEach((_value, i, view) => { view[i] = 9; });
url.pathname = "/other";
url.searchParams.set("x", "y");
