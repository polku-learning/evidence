import { createDialect, arb, property, scenario } from "@polku/evidence";
import type { RuntimeBoundary } from "@polku/evidence";
import { mintRuntimeBoundary } from "@polku/evidence/harness";

const captureMessage = (fn: () => void): string => {
  try {
    fn();
    return "";
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
};

property({
  cases: [
    { expectedSuffix: "/dist/index.js", specifier: "@polku/evidence" },
    { expectedSuffix: "/dist/harness.js", specifier: "@polku/evidence/harness" },
    { expectedSuffix: "/dist/playwright.js", specifier: "@polku/evidence/playwright" },
  ],
  name: "resolves package self-references to compiled dist entrypoints",
  run: (entry) => ({
    resolvedToDist: import.meta.resolve(entry.specifier).endsWith(entry.expectedSuffix),
    specifier: entry.specifier,
  }),
  spec: ["evidence.dist.exports"],
  want: (entry) => ({
    resolvedToDist: true,
    specifier: entry.specifier,
  }),
});

property({
  arb: arb.integer({ max: 500, min: -500 }),
  name: "runs built property export with arb",
  run: (n) => ({ doubled: n + n, sign: Math.sign(n) }),
  spec: ["evidence.dist.property.arb"],
  want: (n) => ({ doubled: n * 2, sign: Math.sign(n) }),
});

property({
  cases: ["alpha", "beta", "gamma"],
  name: "runs built property export with cases",
  run: (word) => ({ length: word.length, upper: word.toUpperCase() }),
  spec: ["evidence.dist.property.cases"],
  want: (word) => ({
    length: word.length,
    upper: word === "alpha" ? "ALPHA" : word === "beta" ? "BETA" : "GAMMA",
  }),
});

type DistDialectSpec = "dist.dialect.prop" | "dist.dialect.scenario";
const distDialect = createDialect<DistDialectSpec>();

distDialect.property({
  arb: distDialect.arb.integer({ max: 200, min: -200 }),
  name: "runs createDialect property and arb from built export",
  run: (n) => ({ sum: n + 10 }),
  spec: ["dist.dialect.prop"],
  want: (n) => ({ sum: 10 + n }),
});

let distOpenCalls = 0;

interface DistWorld {
  readonly openCalls: () => number;
  readonly record: (key: string, value: number) => Promise<number>;
}

const distBoundary = mintRuntimeBoundary({
  kind: "dist-memory",
  open: async (): Promise<DistWorld> => {
    distOpenCalls += 1;
    const store = new Map<string, number>();
    return {
      openCalls: () => distOpenCalls,
      record: async (key, value) => {
        store.set(key, value);
        return store.get(key) ?? -1;
      },
    };
  },
});

scenario({
  boundary: distBoundary,
  name: "runs built scenario and mintRuntimeBoundary exports for single run",
  run: async (world) => ({
    openCount: world.openCalls(),
    stored: await world.record("single", 99),
  }),
  spec: ["evidence.dist.scenario.single"],
  want: () => ({
    openCount: 1,
    stored: 99,
  }),
});

distDialect.scenario({
  boundary: distBoundary,
  cases: [
    { key: "k1", value: 1 },
    { key: "k2", value: 2 },
  ],
  name: "runs createDialect scenario with cases over built boundary",
  run: async (world, item) => ({
    openCount: world.openCalls(),
    stored: await world.record(item.key, item.value),
  }),
  spec: ["dist.dialect.scenario"],
  want: (item) => ({
    openCount: 1,
    stored: item.value,
  }),
});

scenario({
  arb: arb.integer({ max: 100, min: 1 }),
  boundary: distBoundary,
  name: "runs built scenario export with arb",
  run: async (world, n) => ({
    openCount: world.openCalls(),
    stored: await world.record(`arb-${n}`, n * 3),
  }),
  spec: ["evidence.dist.scenario.arb"],
  want: (n) => ({
    openCount: 1,
    stored: n * 3,
  }),
});

property({
  cases: ["forged-dist-1", "forged-dist-2"],
  name: "rejects forged boundaries through built scenario export",
  run: (name) => {
    const forged = { kind: "dist-memory" } as unknown as RuntimeBoundary<"dist-memory", DistWorld>;
    return {
      message: captureMessage(() => {
        scenario({
          boundary: forged,
          name,
          run: () => ({ ok: 1 }),
          spec: ["evidence.dist.forged"],
          want: () => ({ ok: 1 }),
        });
      }),
    };
  },
  spec: ["evidence.dist.forged"],
  want: (name) => ({
    message: `scenario "${name}" requires a RuntimeBoundary from mintRuntimeBoundary()`,
  }),
});
