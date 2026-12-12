import { spawnSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";

import { property } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");

const withTempDir = <T>(prefix: string, fn: (dir: string) => T): T => {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
};

const setupIsolatedEvidence = (dir: string): void => {
  const pkgDir = path.join(dir, "node_modules/@polku/evidence");
  mkdirSync(pkgDir, { recursive: true });
  cpSync(path.join(ROOT, "package.json"), path.join(pkgDir, "package.json"));
  cpSync(path.join(ROOT, "dist"), path.join(pkgDir, "dist"), { recursive: true });
  for (const dep of ["fast-check", "pure-rand"]) {
    const src = path.join(ROOT, "node_modules", dep);
    symlinkSync(src, path.join(dir, "node_modules", dep), "dir");
  }
  writeFileSync(
    path.join(dir, "package.json"),
    JSON.stringify({ name: "isolated-consumer", private: true, type: "module" }),
    "utf8"
  );
};

property({
  cases: ["page-helper", "locator-helper"],
  name: "emits clean consumer declarations for exported dom(page) and dom(locator) helpers",
  run: (mode) =>
    withTempDir("evidence-dts-", (dir) => {
      setupIsolatedEvidence(dir);
      for (const dep of ["@playwright", "playwright", "playwright-core", "@types"]) {
        const src = path.join(ROOT, "node_modules", dep);
        symlinkSync(src, path.join(dir, "node_modules", dep), "dir");
      }
      const outDir = path.join(dir, "out");
      const entry = path.join(dir, "helpers.ts");
      const body =
        mode === "page-helper"
          ? [
              'import type { Page } from "@playwright/test";',
              'import type { DomExpect } from "@polku/evidence/playwright";',
              "export const pageAssertions = (dom: DomExpect, page: Page) => dom(page);",
            ].join("\n")
          : [
              'import type { Locator } from "@playwright/test";',
              'import type { DomExpect } from "@polku/evidence/playwright";',
              "export const locatorAssertions = (dom: DomExpect, locator: Locator) => dom(locator);",
            ].join("\n");
      writeFileSync(entry, `${body}\n`, "utf8");
      const res = spawnSync(
        TSC,
        [
          "--ignoreConfig",
          "--declaration",
          "--emitDeclarationOnly",
          "--outDir",
          outDir,
          "--pretty",
          "false",
          "--strict",
          "--target",
          "es2023",
          "--lib",
          "es2023,dom",
          "--module",
          "es2022",
          "--moduleResolution",
          "bundler",
          "--skipLibCheck",
          entry,
        ],
        { cwd: dir, encoding: "utf8" }
      );
      const dtsPath = path.join(outDir, "helpers.d.ts");
      const dts = res.status === 0 ? readFileSync(dtsPath, "utf8") : "";
      const expectedType =
        mode === "page-helper" ? "DomPageAssertions" : "DomLocatorAssertions";
      return {
        exitCode: res.status ?? -1,
        hasExpectedType: dts.includes(expectedType),
        output: `${res.stdout ?? ""}${res.stderr ?? ""}`.trim(),
      };
    }),
  spec: ["evidence.playwright.dts"],
  timeout: 30_000,
  want: () => ({
    exitCode: 0,
    hasExpectedType: true,
    output: "",
  }),
});

property({
  cases: ["arb-and-dialect", "missing-vitest-property", "missing-vitest-scenario", "missing-playwright-walk"],
  name: "loads arb without vitest and raises actionable peer errors when optional peers are missing",
  run: (scenarioName) =>
    withTempDir("evidence-isolated-", (dir) => {
      setupIsolatedEvidence(dir);
      const script =
        scenarioName === "arb-and-dialect"
          ? [
              'import { arb, createDialect } from "@polku/evidence";',
              "const dialect = createDialect();",
              "const ok = typeof arb.integer === 'function' && typeof dialect.property === 'function';",
              "console.log(JSON.stringify({ ok }));",
            ].join("\n")
          : scenarioName === "missing-vitest-property"
            ? [
                'import { property } from "@polku/evidence";',
                "try {",
                '  property({ cases: [1, 2], name: "x", run: (n) => ({ n }), spec: ["s"], want: (n) => ({ n }) });',
                "  console.log(JSON.stringify({ threw: false }));",
                "} catch (err) {",
                "  const message = err instanceof Error ? err.message : String(err);",
                "  console.log(JSON.stringify({ threw: true, message }));",
                "}",
              ].join("\n")
            : scenarioName === "missing-vitest-scenario"
              ? [
                  'import { mintRuntimeBoundary } from "@polku/evidence/harness";',
                  'import { scenario } from "@polku/evidence";',
                  'const boundary = mintRuntimeBoundary({ kind: "k", open: () => ({ ok: 1 }) });',
                  "try {",
                  '  scenario({ boundary, name: "x", run: () => ({ ok: 1 }), spec: ["s"], want: () => ({ ok: 1 }) });',
                  "  console.log(JSON.stringify({ threw: false }));",
                  "} catch (err) {",
                  "  const message = err instanceof Error ? err.message : String(err);",
                  "  console.log(JSON.stringify({ threw: true, message }));",
                  "}",
                ].join("\n")
              : [
                  'import { walk } from "@polku/evidence/playwright";',
                  "try {",
                  '  walk({ name: "x", run: async () => ({ ok: 1 }), spec: ["s"], want: () => ({ ok: 1 }) });',
                  "  console.log(JSON.stringify({ threw: false }));",
                  "} catch (err) {",
                  "  const message = err instanceof Error ? err.message : String(err);",
                  "  console.log(JSON.stringify({ threw: true, message }));",
                  "}",
                ].join("\n");
      const entry = path.join(dir, "check.mjs");
      writeFileSync(entry, `${script}\n`, "utf8");
      const res = spawnSync(process.execPath, [entry], {
        cwd: dir,
        encoding: "utf8",
      });
      const parsed =
        res.status === 0
          ? (JSON.parse((res.stdout ?? "").trim()) as {
              readonly message?: string;
              readonly ok?: boolean;
              readonly threw?: boolean;
            })
          : { message: `${res.stdout ?? ""}${res.stderr ?? ""}`.trim(), ok: false, threw: false };
      if (scenarioName === "arb-and-dialect") {
        return {
          exitCode: res.status ?? -1,
          hasInstallHint: true,
          hasPeerRange: true,
          hasRawModuleError: false,
          ok: parsed.ok === true,
        };
      }
      const msg = parsed.message ?? "";
      const expectedRange =
        scenarioName === "missing-playwright-walk" ? ">=1.50.0 <2" : ">=4.0.0 <6";
      const expectedPkg =
        scenarioName === "missing-playwright-walk" ? "@playwright/test" : "vitest";
      return {
        exitCode: res.status ?? -1,
        hasInstallHint: msg.includes(expectedPkg) && msg.includes("install"),
        hasPeerRange: msg.includes(expectedRange),
        hasRawModuleError:
          msg.includes("ERR_MODULE_NOT_FOUND") || msg.includes("MODULE_NOT_FOUND"),
        ok: parsed.threw === true,
      };
    }),
  spec: ["evidence.peers.optional"],
  timeout: 30_000,
  want: () => ({
    exitCode: 0,
    hasInstallHint: true,
    hasPeerRange: true,
    hasRawModuleError: false,
    ok: true,
  }),
});

property({
  cases: [3, 5],
  name: "caches @playwright/test filesystem and module resolution across repeated walk() calls",
  run: (callCount) =>
    withTempDir("evidence-pw-cache-", (dir) => {
      setupIsolatedEvidence(dir);
      const stubDir = path.join(dir, "node_modules/@playwright/test");
      mkdirSync(stubDir, { recursive: true });
      writeFileSync(
        path.join(stubDir, "package.json"),
        JSON.stringify({ main: "index.cjs", name: "@playwright/test", version: "1.65.2" }),
        "utf8"
      );
      writeFileSync(
        path.join(stubDir, "index.cjs"),
        [
          "globalThis.__pwLoadCount = (globalThis.__pwLoadCount || 0) + 1;",
          "globalThis.__pwTestCalls = 0;",
          "exports.expect = () => ({});",
          "exports.test = () => { globalThis.__pwTestCalls += 1; };",
        ].join("\n"),
        "utf8"
      );
      const entry = path.join(dir, "cache-check.mjs");
      writeFileSync(
        entry,
        [
          'import fs from "node:fs";',
          'import module from "node:module";',
          'import path from "node:path";',
          'const manifest = path.join(process.cwd(), "package.json");',
          "let existsChecks = 0;",
          "let resolveCalls = 0;",
          "const origExistsSync = fs.existsSync;",
          "fs.existsSync = (p) => {",
          "  if (String(p) === manifest) existsChecks += 1;",
          "  return origExistsSync(p);",
          "};",
          "const origCreateRequire = module.createRequire;",
          "module.createRequire = (filename) => {",
          "  const req = origCreateRequire(filename);",
          "  if (String(filename) === manifest) {",
          "    return Object.assign((id) => {",
          '      if (id === "@playwright/test") resolveCalls += 1;',
          "      return req(id);",
          "    }, req);",
          "  }",
          "  return req;",
          "};",
          "module.syncBuiltinESMExports();",
          'const { walk, createPlaywrightDialect } = await import("@polku/evidence/playwright");',
          "const scoped = createPlaywrightDialect();",
          `for (let i = 0; i < ${callCount}; i += 1) {`,
          '  const fn = i % 2 === 0 ? walk : scoped.walk;',
          '  fn({ name: `walk-${i}`, run: async () => ({ i }), spec: ["spec.a"], want: () => ({ i }) });',
          "}",
          "console.log(JSON.stringify({ existsChecks, loadCount: globalThis.__pwLoadCount, resolveCalls, testCalls: globalThis.__pwTestCalls }));",
        ].join("\n"),
        "utf8"
      );
      const res = spawnSync(process.execPath, [entry], {
        cwd: dir,
        encoding: "utf8",
      });
      const parsed =
        res.status === 0
          ? (JSON.parse((res.stdout ?? "").trim()) as {
              readonly existsChecks: number;
              readonly loadCount: number;
              readonly resolveCalls: number;
              readonly testCalls: number;
            })
          : { existsChecks: -1, loadCount: -1, resolveCalls: -1, testCalls: -1 };
      return {
        exitCode: res.status ?? -1,
        existsChecks: parsed.existsChecks,
        loadCount: parsed.loadCount,
        resolveCalls: parsed.resolveCalls,
        testCalls: parsed.testCalls,
      };
    }),
  spec: ["evidence.playwright.cache"],
  timeout: 30_000,
  want: (callCount) => ({
    exitCode: 0,
    existsChecks: 1,
    loadCount: 1,
    resolveCalls: 1,
    testCalls: callCount,
  }),
});
