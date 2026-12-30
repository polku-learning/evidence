import { describe, expect, it } from "vitest";
import { assertEvidenceEqual } from "../src/compare.js";
import { arb, property } from "../src/index.js";

const captureMessage = (fn: () => void): string => {
  try {
    fn();
    return "";
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
};

property({
  cases: [1, 2],
  name: "Map equal added fields pass",
  run: (n) => {
    const actual = Object.assign(new Map([["x", n]]), { metadata: { label: "same" } });
    const expected = Object.assign(new Map([["x", n]]), { metadata: { label: "same" } });
    assertEvidenceEqual(actual, expected);
    return { ok: true };
  },
  spec: ["evidence.map-own-fields.pass"],
  want: () => ({ ok: true }),
});

property({
  cases: [1, 2],
  name: "Map differing added fields fail",
  run: (n) => {
    const actual = Object.assign(new Map([["x", n]]), { metadata: { label: "actual" } });
    const expected = Object.assign(new Map([["x", n]]), { metadata: { label: "expected" } });
    return { throws: captureMessage(() => assertEvidenceEqual(actual, expected)).includes("Evidence mismatch") };
  },
  spec: ["evidence.map-own-fields.fail"],
  want: () => ({ throws: true }),
});

property({
  cases: [1, 2],
  name: "Set equal added fields pass",
  run: (n) => {
    const actual = Object.assign(new Set([n]), { metadata: { label: "same" } });
    const expected = Object.assign(new Set([n]), { metadata: { label: "same" } });
    assertEvidenceEqual(actual, expected);
    return { ok: true };
  },
  spec: ["evidence.set-own-fields.pass"],
  want: () => ({ ok: true }),
});

property({
  cases: [1, 2],
  name: "Set differing added fields fail",
  run: (n) => {
    const actual = Object.assign(new Set([n]), { metadata: { label: "actual" } });
    const expected = Object.assign(new Set([n]), { metadata: { label: "expected" } });
    return { throws: captureMessage(() => assertEvidenceEqual(actual, expected)).includes("Evidence mismatch") };
  },
  spec: ["evidence.set-own-fields.fail"],
  want: () => ({ throws: true }),
});

property({
  cases: [1, 2],
  name: "Map nested getter added fields are materialized",
  run: (n) => {
    const actual = Object.assign(new Map([["x", n]]), { get metadata() { return { label: "actual" }; } });
    const expected = Object.assign(new Map([["x", n]]), { get metadata() { return { label: "expected" }; } });
    return { throws: captureMessage(() => assertEvidenceEqual(actual, expected)).includes("Evidence mismatch") };
  },
  spec: ["evidence.map-own-fields.getter"],
  want: () => ({ throws: true }),
});

property({
  cases: [1, 2],
  name: "Set nested getter added fields are materialized",
  run: (n) => {
    const actual = Object.assign(new Set([n]), { get metadata() { return { label: "actual" }; } });
    const expected = Object.assign(new Set([n]), { get metadata() { return { label: "expected" }; } });
    return { throws: captureMessage(() => assertEvidenceEqual(actual, expected)).includes("Evidence mismatch") };
  },
  spec: ["evidence.set-own-fields.getter"],
  want: () => ({ throws: true }),
});

describe("direct", () => {
  it("correct metadata passes", () => {
    const map = (label: string) => Object.assign(new Map([["x", 3]]), { metadata: { label } });
    const set = (label: string) => Object.assign(new Set([3]), { metadata: { label } });
    assertEvidenceEqual(map("same"), map("same"));
    assertEvidenceEqual(set("same"), set("same"));
  });
  it("incorrect metadata throws", () => {
    const map = (label: string) => Object.assign(new Map([["x", 3]]), { metadata: { label } });
    const set = (label: string) => Object.assign(new Set([3]), { metadata: { label } });
    expect(() => assertEvidenceEqual(map("actual"), map("expected"))).toThrow();
    expect(() => assertEvidenceEqual(set("actual"), set("expected"))).toThrow();
  });
});
