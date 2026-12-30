import { property } from "../../../src/index.js";
const map = (n: number) => Object.assign(new Map([[n, "x"]]), { label: "book" });
const set = (n: number) => Object.assign(new Set([n]), { label: "book" });
const array = (n: number) => Object.assign([n], { label: "book" });

property({
  cases: [1, 2], name: "map extra field",
  run: (n) => ({ rows: map(n) }),
  spec: ["neg.map-extra-field"],
  want: (n) => ({ rows: Object.assign(map(n), { extra: 1 }) }),
});
property({
  cases: [1, 2], name: "set extra field",
  run: (n) => ({ rows: set(n) }),
  spec: ["neg.set-extra-field"],
  want: (n) => ({ rows: Object.assign(set(n), { extra: 1 }) }),
});
property({
  cases: [1, 2], name: "array extra field",
  run: (n) => ({ rows: array(n) }),
  spec: ["neg.array-extra-field"],
  want: (n) => ({ rows: Object.assign(array(n), { extra: 1 }) }),
});
property({
  cases: [1, 2], name: "map nested extra field",
  run: (n) => ({ rows: Object.assign(map(n), { meta: { count: 1 } }) }),
  spec: ["neg.map-nested-extra-field"],
  want: (n) => ({ rows: Object.assign(map(n), { meta: { count: 1, extra: 1 } }) }),
});
