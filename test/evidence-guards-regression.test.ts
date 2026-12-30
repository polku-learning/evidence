import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll } from "vitest";

import { assertEvidenceEqual } from "../src/compare.js";
import { mintRuntimeBoundary } from "../src/harness.js";
import { arb, property, scenario } from "../src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const PACKAGE_JSON_PATH = path.join(ROOT, "package.json");

// --- #47 & #72: Node engine minimum and nested Set isDeepStrictEqual guard ---

const parseSemver = (v: string): readonly [number, number, number] => {
  const parts = v.split(".").map(Number);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
};

const cmpSemver = (
  a: readonly [number, number, number],
  b: readonly [number, number, number]
): number => {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
};

const satisfiesSimpleComparator = (version: string, comparator: string): boolean => {
  const v = parseSemver(version);
  if (comparator.startsWith("^")) {
    const base = parseSemver(comparator.slice(1));
    return v[0] === base[0] && cmpSemver(v, base) >= 0;
  }
  if (comparator.startsWith(">=")) {
    return cmpSemver(v, parseSemver(comparator.slice(2))) >= 0;
  }
  return false;
};

const satisfiesNodeRange = (version: string, range: string): boolean =>
  range
    .split("||")
    .map((branch) => branch.trim())
    .some((branch) =>
      branch
        .split(/\s+/u)
        .filter((part) => part.length > 0)
        .every((comp) => satisfiesSimpleComparator(version, comp))
    );

const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8")) as {
  readonly engines?: { readonly node?: string };
};

property({
  cases: [
    { expected: false, version: "20.0.0" },
    { expected: false, version: "20.2.0" },
    { expected: true, version: "20.3.0" },
    { expected: false, version: "22.21.1" },
    { expected: true, version: "22.22.1" },
    { expected: true, version: "24.0.0" },
  ],
  name: "declares engines.node excluding pre-AbortSignal.any (<20.3.0) and buggy nested-Set Node 22.21.1",
  run: ({ version }) => ({
    admitted: satisfiesNodeRange(version, pkg.engines?.node ?? ""),
    version,
  }),
  spec: ["evidence.engines.node"],
  want: ({ expected, version }) => ({
    admitted: expected,
    version,
  }),
});

const makeNestedSetA = (): Set<unknown> =>
  new Set<unknown>([0, new Set([1, 2, 3]), new Set([4, 5, 6])]);

const makeNestedSetB = (): Set<unknown> =>
  new Set<unknown>([
    0,
    new Set<unknown>([1, new Set([2, 3]), new Set([20, 30])]),
    new Set<unknown>([4, new Set([5, 6]), new Set([50, 60])]),
  ]);

property({
  cases: ["a-vs-b", "b-vs-a", "a-vs-a", "b-vs-b"] as const,
  name: "rejects unequal nested mixed Sets in both directions and accepts equivalent nested Sets",
  run: (mode) => {
    const actual = mode === "a-vs-b" || mode === "a-vs-a" ? makeNestedSetA() : makeNestedSetB();
    const expected = mode === "a-vs-a" || mode === "b-vs-a" ? makeNestedSetA() : makeNestedSetB();
    let threw = false;
    try {
      assertEvidenceEqual(actual, expected);
    } catch {
      threw = true;
    }
    return { mode, threw };
  },
  spec: ["evidence.compare.nested-set"],
  want: (mode) => ({
    mode,
    threw: mode === "a-vs-b" || mode === "b-vs-a",
  }),
});

// --- #73: Declaration specifier guard for from, side-effect import, and import() types ---

const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//gu, "").replace(/\/\/[^\n]*/gu, "");

const findRelativeTsSpecifiers = (dtsSource: string): readonly string[] => {
  const cleaned = stripComments(dtsSource);
  const patterns = [
    /\b(?:from|import)\s*["'](\.\.?\/[^"']+\.(?:ts|tsx|mts|cts))["']/gu,
    /\bimport\s*\(\s*["'](\.\.?\/[^"']+\.(?:ts|tsx|mts|cts))["']\s*\)/gu,
  ];
  const matches = new Set<string>();
  for (const pattern of patterns) {
    for (const match of cleaned.matchAll(pattern)) {
      if (match[1]) matches.add(match[1]);
    }
  }
  return [...matches].sort();
};

const dtsFiles = fs
  .readdirSync(DIST_DIR)
  .filter((name) => name.endsWith(".d.ts"))
  .sort();

const [firstDts, secondDts, ...restDts] = dtsFiles;
if (!firstDts || !secondDts) {
  throw new Error("Expected at least 2 dist/*.d.ts files");
}

property({
  cases: [firstDts, secondDts, ...restDts],
  name: "emits zero relative .ts specifiers across all declaration syntaxes in dist/*.d.ts",
  run: (file) => {
    const content = fs.readFileSync(path.join(DIST_DIR, file), "utf8");
    return {
      file,
      relativeTsSpecifiers: findRelativeTsSpecifiers(content),
    };
  },
  spec: ["evidence.dist.dts-specifiers"],
  want: (file) => ({
    file,
    relativeTsSpecifiers: [],
  }),
});

property({
  cases: [
    {
      code: 'export type Unused = import("./types.ts").Evidence<{ n: number }>;',
      expected: ["./types.ts"],
      kind: "import-type-ts",
    },
    {
      code: 'import "./types.ts";',
      expected: ["./types.ts"],
      kind: "side-effect-import-ts",
    },
    {
      code: 'export { foo } from "./types.ts";',
      expected: ["./types.ts"],
      kind: "reexport-from-ts",
    },
    {
      code: 'export type Valid = import("./types.js").Evidence<{ n: number }>;\nimport "./types.js";',
      expected: [],
      kind: "valid-js-specifiers",
    },
  ],
  name: "detects relative .ts specifiers in import() types, side-effect imports, and from clauses",
  run: ({ code, kind }) => ({
    kind,
    relativeTsSpecifiers: findRelativeTsSpecifiers(code),
  }),
  spec: ["evidence.dist.dts-specifiers.sensitivity"],
  want: ({ expected, kind }) => ({
    kind,
    relativeTsSpecifiers: expected,
  }),
});

// --- #76: True isolated optional-peer consumer tests ---

const resolveDepDir = (pkgName: string): string => {
  const direct = path.join(ROOT, "node_modules", pkgName);
  return fs.realpathSync(direct);
};

const runIsolatedConsumer = (options: {
  readonly includeVitest: boolean;
  readonly script: string;
}): { readonly exitCode: number; readonly stderr: string; readonly stdout: string } => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "evidence-peer-iso-"));
  try {
    fs.writeFileSync(
      path.join(tempDir, "package.json"),
      JSON.stringify({ name: "isolated-consumer", private: true, type: "module" }),
      "utf8"
    );
    const nmDir = path.join(tempDir, "node_modules");
    const polkuDir = path.join(nmDir, "@polku");
    const pkgDir = path.join(polkuDir, "evidence");
    fs.mkdirSync(pkgDir, { recursive: true });
    fs.copyFileSync(path.join(ROOT, "package.json"), path.join(pkgDir, "package.json"));
    fs.cpSync(DIST_DIR, path.join(pkgDir, "dist"), { recursive: true });
    fs.symlinkSync(resolveDepDir("fast-check"), path.join(nmDir, "fast-check"));
    if (options.includeVitest) {
      fs.symlinkSync(resolveDepDir("vitest"), path.join(nmDir, "vitest"));
    }

    const entryFile = path.join(tempDir, "check.mjs");
    fs.writeFileSync(entryFile, options.script, "utf8");

    const res = spawnSync(process.execPath, [entryFile], {
      cwd: tempDir,
      encoding: "utf8",
    });
    return {
      exitCode: res.status ?? -1,
      stderr: (res.stderr ?? "").trim(),
      stdout: (res.stdout ?? "").trim(),
    };
  } finally {
    fs.rmSync(tempDir, { force: true, recursive: true });
  }
};

property({
  cases: ["harness-only", "root-without-playwright", "harness-only-rejects-root"] as const,
  name: "resolves @polku/evidence/harness without any test runner peer and root without Playwright",
  run: (mode) => {
    if (mode === "harness-only") {
      const res = runIsolatedConsumer({
        includeVitest: false,
        script: [
          'import { mintRuntimeBoundary } from "@polku/evidence/harness";',
          'const b = mintRuntimeBoundary({ kind: "iso", open: () => ({ ok: 1 }) });',
          'console.log(JSON.stringify({ kind: b.kind }));',
        ].join("\n"),
      });
      return {
        mode,
        ok: res.exitCode === 0 && res.stdout === '{"kind":"iso"}',
      };
    }
    if (mode === "root-without-playwright") {
      const res = runIsolatedConsumer({
        includeVitest: true,
        script: [
          'import { arb, createDialect, property, scenario } from "@polku/evidence";',
          'console.log(JSON.stringify({ hasAll: typeof property === "function" && typeof scenario === "function" && typeof createDialect === "function" && typeof arb.integer === "function" }));',
        ].join("\n"),
      });
      return {
        mode,
        ok: res.exitCode === 0 && res.stdout === '{"hasAll":true}',
      };
    }
    // Negative control: harness-only consumer has no vitest, so importing root must fail.
    const res = runIsolatedConsumer({
      includeVitest: false,
      script: 'import "@polku/evidence";',
    });
    return {
      mode,
      ok: res.exitCode !== 0 && res.stderr.includes("vitest"),
    };
  },
  spec: ["evidence.dist.peer-isolation"],
  want: (mode) => ({
    mode,
    ok: true,
  }),
});

// --- #71: Default arb run count regression guard (property = 100, scenario = 20) ---

let propertyDefaultRuns = 0;
property({
  arb: arb.integer({ max: 100_000, min: -100_000 }),
  name: "executes all 100 default property arb runs",
  run: (n) => {
    propertyDefaultRuns += 1;
    return { doubled: n + n };
  },
  spec: ["evidence.property.default-runs"],
  want: (n) => ({ doubled: n * 2 }),
});

let scenarioDefaultRuns = 0;
const countBoundary = mintRuntimeBoundary({
  kind: "default-run-count",
  open: () => ({ ok: true }),
});

scenario({
  arb: arb.integer({ max: 100_000, min: -100_000 }),
  boundary: countBoundary,
  name: "executes all 20 default scenario arb runs",
  run: (_world, n) => {
    scenarioDefaultRuns += 1;
    return { tripled: n + n + n };
  },
  spec: ["evidence.scenario.default-runs"],
  want: (n) => ({ tripled: n * 3 }),
});

afterAll(() => {
  if (propertyDefaultRuns !== 100) {
    throw new Error(`Expected 100 default property runs, observed ${propertyDefaultRuns}`);
  }
  if (scenarioDefaultRuns !== 20) {
    throw new Error(`Expected 20 default scenario runs, observed ${scenarioDefaultRuns}`);
  }
});
