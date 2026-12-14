import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { property } from "../src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");
const CONSUMER_FIXTURE = path.join(ROOT, "test/fixtures/consumer/strict-consumer.ts");

const dtsFiles = readdirSync(DIST_DIR)
  .filter((name) => name.endsWith(".d.ts"))
  .sort();

const [firstDts, secondDts, ...restDts] = dtsFiles;
if (!firstDts || !secondDts) {
  throw new Error("Expected at least 2 .d.ts files in dist/");
}

property({
  cases: [firstDts, secondDts, ...restDts],
  name: "emits zero .ts relative specifiers in dist/*.d.ts",
  run: (file) => {
    const content = readFileSync(path.join(DIST_DIR, file), "utf8");
    const tsSpecifiers = content
      .split("\n")
      .filter((line) => /\bfrom\s+["']\.[^"']*\.ts["']/.test(line));
    return {
      file,
      tsSpecifierCount: tsSpecifiers.length,
    };
  },
  spec: ["evidence.dist.js-specifiers"],
  want: (file) => ({
    file,
    tsSpecifierCount: 0,
  }),
});

interface ResolverMode {
  readonly module: string;
  readonly moduleResolution: string;
}

const RESOLVER_MODES: readonly [ResolverMode, ResolverMode, ...ResolverMode[]] = [
  { module: "es2022", moduleResolution: "bundler" },
  { module: "nodenext", moduleResolution: "nodenext" },
  { module: "node16", moduleResolution: "node16" },
];

property({
  cases: RESOLVER_MODES,
  name: "compiles strict consumer with exactOptionalPropertyTypes and declaration emit against dist/",
  run: (mode) => {
    const outDir = mkdtempSync(path.join(os.tmpdir(), "evidence-consumer-"));
    try {
      const res = spawnSync(
        TSC,
        [
          "--ignoreConfig",
          "--pretty",
          "false",
          "--strict",
          "--exactOptionalPropertyTypes",
          "--noUncheckedIndexedAccess",
          "--noImplicitReturns",
          "--declaration",
          "--emitDeclarationOnly",
          "--rootDir",
          path.dirname(CONSUMER_FIXTURE),
          "--outDir",
          outDir,
          "--target",
          "es2023",
          "--lib",
          "es2023,dom",
          "--types",
          "node",
          "--module",
          mode.module,
          "--moduleResolution",
          mode.moduleResolution,
          "--skipLibCheck",
          CONSUMER_FIXTURE,
        ],
        { cwd: ROOT, encoding: "utf8" }
      );
      const output = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
      const emittedDts = existsSync(path.join(outDir, "strict-consumer.d.ts"));
      return {
        emittedDts,
        exitZero: res.status === 0,
        moduleResolution: mode.moduleResolution,
        output,
      };
    } finally {
      rmSync(outDir, { force: true, recursive: true });
    }
  },
  spec: ["evidence.dist.strict-consumer"],
  timeout: 30_000,
  want: (mode) => ({
    emittedDts: true,
    exitZero: true,
    moduleResolution: mode.moduleResolution,
    output: "",
  }),
});
