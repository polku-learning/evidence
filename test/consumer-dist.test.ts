import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { property } from "../src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const DIST_DIR = path.join(ROOT, "dist");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");
const TSC_MIN = path.join(ROOT, "node_modules/typescript-min/bin/tsc");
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

const NON_HOISTED_CONSUMER_SOURCE = `import { arb, createDialect, type Arb, type Arbitrary } from "@polku/evidence";

type CanonId = "spec.a" | "spec.b";

export const gateSpecArb = arb.record({
  allow: arb.boolean(),
  count: arb.integer({ min: 0, max: 100 }),
  tag: arb.constantFrom("alpha", "beta"),
});

export const explicitGateSpecArb: Arbitrary<{
  readonly allow: boolean;
  readonly count: number;
  readonly tag: "alpha" | "beta";
}> = gateSpecArb;

const dialect = createDialect<CanonId>();
export const dialectArb = dialect.arb;
export const explicitDialectArb: Arb = dialect.arb;

export const { property, scenario, arb: destructuredArb } = createDialect<CanonId>();
`;

property({
  cases: RESOLVER_MODES,
  name: "emits declarations for non-hoisted ESM consumer exporting arb helpers without TS2883",
  run: (mode) => {
    const consumerDir = mkdtempSync(path.join(os.tmpdir(), "evidence-non-hoisted-"));
    try {
      const srcDir = path.join(consumerDir, "src");
      const outDir = path.join(consumerDir, "out");
      const pkgDir = path.join(consumerDir, "node_modules/@polku/evidence");
      const nestedFastCheckDir = path.join(pkgDir, "node_modules/fast-check");

      mkdirSync(srcDir, { recursive: true });
      mkdirSync(pkgDir, { recursive: true });

      writeFileSync(
        path.join(consumerDir, "package.json"),
        JSON.stringify({ name: "non-hoisted-consumer", private: true, type: "module" }, null, 2),
        "utf8"
      );
      cpSync(path.join(ROOT, "package.json"), path.join(pkgDir, "package.json"));
      cpSync(DIST_DIR, path.join(pkgDir, "dist"), { dereference: true, recursive: true });
      cpSync(path.join(ROOT, "node_modules/fast-check"), nestedFastCheckDir, {
        dereference: true,
        recursive: true,
      });

      const consumerFile = path.join(srcDir, "helpers.ts");
      writeFileSync(consumerFile, NON_HOISTED_CONSUMER_SOURCE, "utf8");

      const res = spawnSync(
        TSC,
        [
          "--ignoreConfig",
          "--pretty",
          "false",
          "--strict",
          "--declaration",
          "--emitDeclarationOnly",
          "--rootDir",
          srcDir,
          "--outDir",
          outDir,
          "--target",
          "es2023",
          "--lib",
          "es2023,dom",
          "--module",
          mode.module,
          "--moduleResolution",
          mode.moduleResolution,
          "--skipLibCheck",
          consumerFile,
        ],
        { cwd: consumerDir, encoding: "utf8" }
      );
      const output = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
      const emittedDts = existsSync(path.join(outDir, "helpers.d.ts"));
      const hasTs2883 = output.includes("TS2883");
      const rootHasFastCheck = existsSync(path.join(consumerDir, "node_modules/fast-check"));
      return {
        emittedDts,
        exitZero: res.status === 0,
        hasTs2883,
        moduleResolution: mode.moduleResolution,
        output,
        rootHasFastCheck,
      };
    } finally {
      rmSync(consumerDir, { force: true, recursive: true });
    }
  },
  spec: ["evidence.dist.non-hoisted-declaration-emit"],
  timeout: 30_000,
  want: (mode) => ({
    emittedDts: true,
    exitZero: true,
    hasTs2883: false,
    moduleResolution: mode.moduleResolution,
    output: "",
    rootHasFastCheck: false,
  }),
});

const PORTABLE_NO_NODE_CONSUMER_SOURCE = `import {
  arb,
  createDialect,
  property,
  scenario,
  type Immutable,
  type WantBase,
} from "@polku/evidence";
import {
  mintRuntimeBoundary,
  type RuntimeBoundary,
  type ValidSpec,
} from "@polku/evidence/harness";

const boundary: RuntimeBoundary<"mem", { readonly ok: 1 }> = mintRuntimeBoundary({
  kind: "mem",
  open: () => ({ ok: 1 as const }),
});

const d = createDialect<"spec.a" | "spec.b">();
d.property({
  arb: arb.integer(),
  name: "portable core",
  run: (n) => ({ bytes: new Uint8Array([n & 255]), when: new Date(0) }),
  spec: ["spec.a"],
  want: (n) => ({ bytes: new Uint8Array([n & 255]), when: new Date(0) }),
});

scenario({
  boundary,
  name: "portable scenario",
  run: (w) => ({ ok: w.ok }),
  spec: ["spec.b"],
  want: () => ({ ok: 1 }),
});

type ByteReader = {
  readonly BYTES_PER_ELEMENT: number;
  readonly byteLength: number;
  readonly byteOffset: number;
  readonly length: number;
  readonly [index: number]: number;
  readUInt8(offset?: number): number;
  metadata?: { label: string };
};
const reader: ByteReader = {
  BYTES_PER_ELEMENT: 1, byteLength: 1, byteOffset: 0, length: 1,
  0: 7, readUInt8: () => 7,
};
const readonlyReader: Immutable<ByteReader> = reader;
const optionalMetadata: string | undefined = readonlyReader.metadata?.label;
void optionalMetadata;

export type PortableCheck = {
  readonly imm: Immutable<{ bytes: Uint8Array; when: Date; re: RegExp; url: URL }>;
  readonly valid: ValidSpec<"spec.a">;
  readonly want: WantBase<{ readonly ok: 1 }>;
};
void property;
`;

property({
  cases: RESOLVER_MODES,
  name: "compiles portable core and harness consumer without @types/node or skipLibCheck",
  run: (mode) => {
    const consumerDir = mkdtempSync(path.join(os.tmpdir(), "evidence-portable-"));
    try {
      const srcDir = path.join(consumerDir, "src");
      const pkgDir = path.join(consumerDir, "node_modules/@polku/evidence");
      const fastCheckDir = path.join(consumerDir, "node_modules/fast-check");
      const pureRandDir = path.join(consumerDir, "node_modules/pure-rand");

      mkdirSync(srcDir, { recursive: true });
      mkdirSync(pkgDir, { recursive: true });

      writeFileSync(
        path.join(consumerDir, "package.json"),
        JSON.stringify({ name: "portable-consumer", private: true, type: "module" }, null, 2),
        "utf8"
      );
      cpSync(path.join(ROOT, "package.json"), path.join(pkgDir, "package.json"));
      cpSync(DIST_DIR, path.join(pkgDir, "dist"), { dereference: true, recursive: true });
      cpSync(path.join(ROOT, "node_modules/fast-check"), fastCheckDir, {
        dereference: true,
        recursive: true,
      });
      const fastCheckRequire = createRequire(path.join(ROOT, "node_modules/fast-check/package.json"));
      const pureRandSrc = path.dirname(fastCheckRequire.resolve("pure-rand/package.json"));
      cpSync(pureRandSrc, pureRandDir, { dereference: true, recursive: true });

      const consumerFile = path.join(srcDir, "portable.ts");
      writeFileSync(consumerFile, PORTABLE_NO_NODE_CONSUMER_SOURCE, "utf8");

      const res = spawnSync(
        TSC,
        [
          "--ignoreConfig",
          "--noEmit",
          "--pretty",
          "false",
          "--strict",
          "--exactOptionalPropertyTypes",
          "--noUncheckedIndexedAccess",
          "--noImplicitReturns",
          "--target",
          "es2023",
          "--lib",
          "es2023,dom",
          "--types",
          "",
          "--module",
          mode.module,
          "--moduleResolution",
          mode.moduleResolution,
          consumerFile,
        ],
        { cwd: consumerDir, encoding: "utf8" }
      );
      const output = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
      const distTypes = readFileSync(path.join(DIST_DIR, "types.d.ts"), "utf8");
      const hasAmbientBuffer = /\bBuffer\b|\bNodeJS\b/.test(distTypes);
      return {
        exitZero: res.status === 0,
        hasAmbientBuffer,
        moduleResolution: mode.moduleResolution,
        output,
      };
    } finally {
      rmSync(consumerDir, { force: true, recursive: true });
    }
  },
  spec: ["evidence.dist.portable-no-node-types"],
  timeout: 30_000,
  want: (mode) => ({
    exitZero: true,
    hasAmbientBuffer: false,
    moduleResolution: mode.moduleResolution,
    output: "",
  }),
});

const NEGATIVE_MIN_TS_CONSUMER = `import { property } from "@polku/evidence";

property({
  cases: [1, 2],
  name: "empty object rejected on minimum supported TypeScript",
  run: () => ({}),
  spec: ["consumer.min-ts.negative"],
  want: () => ({}),
});
`;

property({
  cases: ["positive", "negative"],
  name: "compiles strict consumer and rejects invalid evidence on minimum declared TypeScript 5.4 without skipLibCheck",
  run: (
    kind
  ): {
    readonly emittedDts: boolean;
    readonly exitZero: boolean;
    readonly hasTs2322: boolean;
    readonly kind: string;
    readonly output: string;
  } => {
    const outDir = mkdtempSync(path.join(os.tmpdir(), "evidence-min-ts-"));
    const cacheRoot = path.join(ROOT, "node_modules/.cache");
    mkdirSync(cacheRoot, { recursive: true });
    const negDir = mkdtempSync(path.join(cacheRoot, "evidence-min-ts-neg-"));
    try {
      if (kind === "positive") {
        const res = spawnSync(
          TSC_MIN,
          [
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
            "es2022",
            "--lib",
            "es2022,dom",
            "--types",
            "node",
            "--module",
            "nodenext",
            "--moduleResolution",
            "nodenext",
            CONSUMER_FIXTURE,
          ],
          { cwd: ROOT, encoding: "utf8" }
        );
        const output = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
        return {
          emittedDts: existsSync(path.join(outDir, "strict-consumer.d.ts")),
          exitZero: res.status === 0,
          hasTs2322: output.includes("TS2322"),
          kind,
          output,
        };
      }
      const negFile = path.join(negDir, "negative-min.ts");
      writeFileSync(negFile, NEGATIVE_MIN_TS_CONSUMER, "utf8");
      const res = spawnSync(
        TSC_MIN,
        [
          "--noEmit",
          "--pretty",
          "false",
          "--strict",
          "--target",
          "es2022",
          "--lib",
          "es2022,dom",
          "--types",
          "node",
          "--module",
          "nodenext",
          "--moduleResolution",
          "nodenext",
          negFile,
        ],
        { cwd: ROOT, encoding: "utf8" }
      );
      const output = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
      return {
        emittedDts: false,
        exitZero: res.status === 0,
        hasTs2322: output.includes("TS2322"),
        kind,
        output: output.includes("TS2322") ? "TS2322" : output,
      };
    } finally {
      rmSync(outDir, { force: true, recursive: true });
      rmSync(negDir, { force: true, recursive: true });
    }
  },
  spec: ["evidence.dist.min-typescript"],
  timeout: 60_000,
  want: (kind) => ({
    emittedDts: kind === "positive",
    exitZero: kind === "positive",
    hasTs2322: kind === "negative",
    kind,
    output: kind === "positive" ? "" : "TS2322",
  }),
});
