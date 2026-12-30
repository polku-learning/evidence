import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arb, property } from "../src/index.js";
import { SyncOnlyError, assertEvidenceEqual } from "../src/compare.js";

const linked = (label: string, paramsFirst: boolean) => {
  const url = new URL("https://example.test/?q=original");
  const params = Object.assign(url.searchParams, { metadata: { label } });
  return paramsFirst ? { label, params, url } : { label, url, params };
};

for (const paramsFirst of [false, true]) {
  property({
    cases: [linked("first", paramsFirst), linked("second", paramsFirst)] as const,
    name: `linked params own fields ${paramsFirst}`,
    run: (x) => {
      x.params.set("q", "changed");
      return {
        label: (x.params as { metadata?: { label?: string } }).metadata?.label ?? "missing",
        query: x.url.searchParams.get("q"),
        same: x.params === x.url.searchParams,
      };
    },
    spec: ["evidence.batch-final.127"],
    want: (x) => ({ label: x.label, query: "changed", same: true }),
  });
}

property({
  arb: arb.integer({ max: 1000, min: -1000 }),
  name: "early arb.pre skip does not poison distinct accounting",
  run: (n) => {
    arb.pre(n >= 0);
    return { n };
  },
  spec: ["evidence.batch-final.53"],
  want: (n) => ({ n }),
});

const pending = new Promise<never>(() => {});
describe("output getter thenable", () => {
  it("rejects a getter hiding an unresolved promise", () => {
    expect(() =>
      assertEvidenceEqual({ get value() { return pending; } }, { get value() { return pending; } })
    ).toThrow(SyncOnlyError);
  });
  it("accepts a concrete getter value", () => {
    assertEvidenceEqual({ get value() { return 42; } }, { get value() { return 42; } });
  });
});
