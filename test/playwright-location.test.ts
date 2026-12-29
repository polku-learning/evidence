import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const PLAYWRIGHT_BIN = path.join(ROOT, "node_modules", ".bin", "playwright");
const DIST_DIR = path.join(ROOT, "dist");
const DIST_PLAYWRIGHT = path.join(DIST_DIR, "playwright.js");

const writeSingleWalkSpec = (specFile: string, playwrightEntry: string): void => {
  writeFileSync(
    specFile,
    [
      `import { walk } from ${JSON.stringify(playwrightEntry)};`,
      "",
      "walk({",
      '  name: "subdir walk",',
      "  run: () => ({ ok: true }),",
      '  spec: ["demo.spec.subdir"],',
      "  want: () => ({ ok: true }),",
      "});",
      "",
    ].join("\n")
  );
};

const createIsolatedEvidenceDist = (parentDir: string): string => {
  const pkgDir = path.join(parentDir, "isolated-evidence");
  mkdirSync(pkgDir, { recursive: true });
  writeFileSync(path.join(pkgDir, "package.json"), '{"name":"@polku/evidence","type":"module"}\n');
  cpSync(DIST_DIR, path.join(pkgDir, "dist"), { recursive: true });
  mkdirSync(path.join(pkgDir, "node_modules"), { recursive: true });
  symlinkSync(path.join(ROOT, "node_modules", "fast-check"), path.join(pkgDir, "node_modules", "fast-check"), "dir");
  return path.join(pkgDir, "dist", "playwright.js");
};

describe("walk() Playwright caller location", () => {
  it("registers tests at the calling spec file and line so CLI file and file:line filters collect them", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-pw-loc-"));
    try {
      const specFile = path.join(dir, "sample.walk.spec.ts");
      const configFile = path.join(dir, "playwright.config.mjs");
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        specFile,
        [
          `import { createPlaywrightDialect, walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          "walk({",
          '  name: "first walk",',
          "  run: () => ({ ok: true }),",
          '  spec: ["demo.spec.1"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
          "const scoped = createPlaywrightDialect();",
          "scoped.walk({",
          '  name: "second walk",',
          "  run: () => ({ ok: true }),",
          '  spec: ["demo.spec.2"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
        ].join("\n")
      );
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(dir)}, testMatch: "**/*.walk.spec.ts" };\n`
      );

      const byFile = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "sample.walk.spec.ts", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(byFile.status).toBe(0);
      expect(byFile.stdout).toContain("sample.walk.spec.ts:3:1");
      expect(byFile.stdout).toContain("sample.walk.spec.ts:11:8");
      expect(byFile.stdout).toContain("Total: 2 tests in 1 file");
      expect(byFile.stdout).not.toContain("dist/playwright.js");

      const byLine = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "sample.walk.spec.ts:11", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(byLine.status).toBe(0);
      expect(byLine.stdout).toContain("sample.walk.spec.ts:11:8");
      expect(byLine.stdout).toContain("second walk");
      expect(byLine.stdout).toContain("Total: 1 test in 1 file");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });

  it("preserves spec file and line for local helper, external helper, createPlaywrightDialect, and missing-caller fallback", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-pw-caller-"));
    try {
      const helperFile = path.join(dir, "helper.ts");
      const specFile = path.join(dir, "wrapped.walk.spec.ts");
      const configFile = path.join(dir, "playwright.config.mjs");
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        helperFile,
        [
          `import { createPlaywrightDialect, walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          "export function externalWalk(name: string, specId: string): void {",
          "  walk({",
          "    caller: externalWalk,",
          "    name,",
          "    run: () => ({ ok: true }),",
          "    spec: [specId],",
          "    want: () => ({ ok: true }),",
          "  });",
          "}",
          "",
          'export const { walk: domainWalk } = createPlaywrightDialect<"domain.spec.1" | "domain.spec.2">();',
          "",
          "export function wrappedDomainWalk(name: string, specId: \"domain.spec.1\" | \"domain.spec.2\"): void {",
          "  domainWalk({",
          "    caller: wrappedDomainWalk,",
          "    name,",
          "    run: () => ({ ok: true }),",
          "    spec: [specId],",
          "    want: () => ({ ok: true }),",
          "  });",
          "}",
          "",
        ].join("\n")
      );
      writeFileSync(
        specFile,
        [
          `import { walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          'import { domainWalk, externalWalk, wrappedDomainWalk } from "./helper.ts";',
          "",
          "function localWalk(name: string, specId: string): void {",
          "  walk({",
          "    caller: localWalk,",
          "    name,",
          "    run: () => ({ ok: true }),",
          "    spec: [specId],",
          "    want: () => ({ ok: true }),",
          "  });",
          "}",
          "",
          "function notOnStack(): void {}",
          "",
          'localWalk("local helper walk", "demo.local.1");',
          "",
          'externalWalk("external helper walk", "demo.external.1");',
          "",
          "domainWalk({",
          '  name: "dialect walk",',
          "  run: () => ({ ok: true }),",
          '  spec: ["domain.spec.1"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
          'wrappedDomainWalk("wrapped dialect walk", "domain.spec.2");',
          "",
          "walk({",
          "  caller: notOnStack,",
          '  name: "fallback caller walk",',
          "  run: () => ({ ok: true }),",
          '  spec: ["demo.fallback.1"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
        ].join("\n")
      );
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(dir)}, testMatch: "**/*.walk.spec.ts" };\n`
      );

      const byFile = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "wrapped.walk.spec.ts", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(byFile.status).toBe(0);
      expect(byFile.stdout).toContain("wrapped.walk.spec.ts:16:1");
      expect(byFile.stdout).toContain("wrapped.walk.spec.ts:18:1");
      expect(byFile.stdout).toContain("wrapped.walk.spec.ts:20:1");
      expect(byFile.stdout).toContain("wrapped.walk.spec.ts:27:1");
      expect(byFile.stdout).toContain("wrapped.walk.spec.ts:29:1");
      expect(byFile.stdout).toContain("Total: 5 tests in 1 file");
      expect(byFile.stdout).not.toContain("helper.ts");
      expect(byFile.stdout).not.toContain("dist/playwright.js");

      for (const [line, expectedName] of [
        [16, "local helper walk"],
        [18, "external helper walk"],
        [20, "dialect walk"],
        [27, "wrapped dialect walk"],
        [29, "fallback caller walk"],
      ] as const) {
        const byLine = spawnSync(
          PLAYWRIGHT_BIN,
          ["test", `--config=${configFile}`, `wrapped.walk.spec.ts:${line}`, "--list"],
          { cwd: ROOT, encoding: "utf8" }
        );
        expect(byLine.status).toBe(0);
        expect(byLine.stdout).toContain(`wrapped.walk.spec.ts:${line}:1`);
        expect(byLine.stdout).toContain(expectedName);
        expect(byLine.stdout).toContain("Total: 1 test in 1 file");
      }
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }, 20_000);

  it("applies options.timeout at test registration time before fixture setup without leaking to siblings or breaking location", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-pw-timeout-"));
    try {
      const specFile = path.join(dir, "timeout.walk.spec.ts");
      const configFile = path.join(dir, "playwright.config.mjs");
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        specFile,
        [
          `import { createPlaywrightDialect, walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          'const { walk: domainWalk } = createPlaywrightDialect<"timeout.1" | "timeout.2">();',
          "",
          "walk({",
          '  name: "custom timeout direct",',
          "  run: () => ({ ok: true }),",
          '  spec: ["timeout.direct"],',
          "  timeout: 1234,",
          "  want: () => ({ ok: true }),",
          "});",
          "",
          "walk({",
          '  name: "sibling default timeout",',
          "  run: () => ({ ok: true }),",
          '  spec: ["timeout.sibling"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
          "domainWalk({",
          '  name: "custom timeout dialect",',
          "  run: () => ({ ok: true }),",
          '  spec: ["timeout.1"],',
          "  timeout: 4321,",
          "  want: () => ({ ok: true }),",
          "});",
          "",
          "domainWalk({",
          '  name: "dialect sibling default timeout",',
          "  run: () => ({ ok: true }),",
          '  spec: ["timeout.2"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
        ].join("\n")
      );
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(dir)}, testMatch: "**/*.walk.spec.ts", timeout: 45000 };\n`
      );

      const jsonRes = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "--list", "--reporter=json"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(jsonRes.status).toBe(0);

      interface ReportSpec {
        readonly file: string;
        readonly line: number;
        readonly tests: readonly { readonly timeout: number }[];
        readonly title: string;
      }
      interface ReportSuite {
        readonly specs?: readonly ReportSpec[];
        readonly suites?: readonly ReportSuite[];
        readonly title: string;
      }

      const report = JSON.parse(jsonRes.stdout) as { readonly suites: readonly ReportSuite[] };
      const collectSpecs = (suites: readonly ReportSuite[]): ReportSpec[] => {
        const out: ReportSpec[] = [];
        for (const suite of suites) {
          if (suite.specs) out.push(...suite.specs);
          if (suite.suites) out.push(...collectSpecs(suite.suites));
        }
        return out;
      };

      const specs = collectSpecs(report.suites);
      const byTitle = new Map(specs.map((spec) => [spec.title, spec]));

      expect(byTitle.get("[timeout.direct] custom timeout direct")).toMatchObject({
        file: "timeout.walk.spec.ts",
        line: 5,
        tests: [{ timeout: 1234 }],
      });
      expect(byTitle.get("[timeout.sibling] sibling default timeout")).toMatchObject({
        file: "timeout.walk.spec.ts",
        line: 13,
        tests: [{ timeout: 45000 }],
      });
      expect(byTitle.get("[timeout.1] custom timeout dialect")).toMatchObject({
        file: "timeout.walk.spec.ts",
        line: 20,
        tests: [{ timeout: 4321 }],
      });
      expect(byTitle.get("[timeout.2] dialect sibling default timeout")).toMatchObject({
        file: "timeout.walk.spec.ts",
        line: 28,
        tests: [{ timeout: 45000 }],
      });

      const byLine = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "timeout.walk.spec.ts:5", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(byLine.status).toBe(0);
      expect(byLine.stdout).toContain("timeout.walk.spec.ts:5:1");
      expect(byLine.stdout).toContain("[timeout.direct] custom timeout direct");
      expect(byLine.stdout).toContain("Total: 1 test in 1 file");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });
});

describe("walk() Playwright subdirectory resolution", () => {
  it("resolves @playwright/test upward from a nested subdirectory without package.json in an isolated install", () => {
    const tmpRoot = mkdtempSync(path.join(tmpdir(), "evidence-pw-isolated-"));
    try {
      const isolatedEntry = createIsolatedEvidenceDist(tmpRoot);
      const projectDir = path.join(tmpRoot, "app");
      const subDir = path.join(projectDir, "e2e", "nested");
      mkdirSync(subDir, { recursive: true });
      mkdirSync(path.join(projectDir, "node_modules", "@playwright"), { recursive: true });
      writeFileSync(path.join(projectDir, "package.json"), '{"type":"module"}\n');
      symlinkSync(
        path.join(ROOT, "node_modules", "@playwright", "test"),
        path.join(projectDir, "node_modules", "@playwright", "test"),
        "dir"
      );

      const specFile = path.join(subDir, "sample.walk.spec.ts");
      const configFile = path.join(projectDir, "playwright.config.mjs");
      writeSingleWalkSpec(specFile, isolatedEntry);
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(subDir)}, testMatch: "**/*.walk.spec.ts" };\n`
      );

      const result = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "sample.walk.spec.ts", "--list"],
        { cwd: subDir, encoding: "utf8" }
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain("sample.walk.spec.ts:3:1");
      expect(result.stdout).toContain("subdir walk");
      expect(result.stdout).toContain("Total: 1 test in 1 file");
      expect(result.stdout).not.toContain("dist/playwright.js");
    } finally {
      rmSync(tmpRoot, { force: true, recursive: true });
    }
  });

  it("resolves the consumer @playwright/test instance from a nested subdirectory without package.json in a dual-instance install", () => {
    const tmpRoot = mkdtempSync(path.join(tmpdir(), "evidence-pw-dual-"));
    try {
      const projectDir = path.join(tmpRoot, "app");
      const subDir = path.join(projectDir, "e2e", "nested");
      const projectNodeModules = path.join(projectDir, "node_modules");
      mkdirSync(subDir, { recursive: true });
      mkdirSync(path.join(projectNodeModules, "@playwright"), { recursive: true });
      writeFileSync(path.join(projectDir, "package.json"), '{"type":"module"}\n');

      // Copy @playwright/test and playwright so the consumer has a distinct module instance
      // from ROOT/node_modules while sharing playwright-core via symlink.
      const pwTestDir = path.join(ROOT, "node_modules", "@playwright", "test");
      const pwTestReq = createRequire(path.join(pwTestDir, "package.json"));
      const pwDir = path.dirname(pwTestReq.resolve("playwright/package.json"));
      const pwCoreDir = path.dirname(createRequire(path.join(pwDir, "package.json")).resolve("playwright-core/package.json"));
      cpSync(pwTestDir, path.join(projectNodeModules, "@playwright", "test"), { recursive: true, dereference: true });
      cpSync(pwDir, path.join(projectNodeModules, "playwright"), { recursive: true, dereference: true });
      symlinkSync(pwCoreDir, path.join(projectNodeModules, "playwright-core"), "dir");

      const specFile = path.join(subDir, "sample.walk.spec.ts");
      const configFile = path.join(projectDir, "playwright.config.mjs");
      writeSingleWalkSpec(specFile, DIST_PLAYWRIGHT);
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(subDir)}, testMatch: "**/*.walk.spec.ts" };\n`
      );

      const consumerCli = path.join(projectNodeModules, "@playwright", "test", "cli.js");
      const result = spawnSync(
        process.execPath,
        [consumerCli, "test", `--config=${configFile}`, "sample.walk.spec.ts", "--list"],
        { cwd: subDir, encoding: "utf8" }
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain("sample.walk.spec.ts:3:1");
      expect(result.stdout).toContain("subdir walk");
      expect(result.stdout).toContain("Total: 1 test in 1 file");
      expect(result.stderr).not.toContain("Playwright Test did not expect test() to be called here");
    } finally {
      rmSync(tmpRoot, { force: true, recursive: true });
    }
  });

  it("throws a clear error with cause when @playwright/test is missing from both cwd ancestors and package install path", () => {
    const tmpRoot = mkdtempSync(path.join(tmpdir(), "evidence-pw-missing-"));
    try {
      const isolatedEntry = createIsolatedEvidenceDist(tmpRoot);
      const projectDir = path.join(tmpRoot, "app");
      const subDir = path.join(projectDir, "e2e", "nested");
      mkdirSync(subDir, { recursive: true });
      writeFileSync(path.join(projectDir, "package.json"), '{"type":"module"}\n');

      const specFile = path.join(subDir, "sample.walk.spec.ts");
      const configFile = path.join(projectDir, "playwright.config.mjs");
      writeSingleWalkSpec(specFile, isolatedEntry);
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(subDir)}, testMatch: "**/*.walk.spec.ts" };\n`
      );

      const rootPlaywrightCli = path.join(ROOT, "node_modules", "@playwright", "test", "cli.js");
      const cliResult = spawnSync(
        process.execPath,
        [rootPlaywrightCli, "test", `--config=${configFile}`, "sample.walk.spec.ts", "--list"],
        { cwd: subDir, encoding: "utf8" }
      );
      expect(cliResult.status).not.toBe(0);
      const combinedOutput = `${cliResult.stdout}\n${cliResult.stderr}`;
      expect(combinedOutput).toContain('Failed to resolve "@playwright/test"');
      expect(combinedOutput).toContain('Install "@playwright/test"');

      const directResult = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          [
            `import { walk } from ${JSON.stringify(isolatedEntry)};`,
            "try {",
            '  walk({ name: "missing", run: () => ({ ok: true }), spec: ["demo.spec.missing"], want: () => ({ ok: true }) });',
            "  process.exit(2);",
            "} catch (err) {",
            "  console.log(JSON.stringify({ message: err.message, causeCode: err.cause?.code }));",
            "}",
          ].join("\n"),
        ],
        { cwd: subDir, encoding: "utf8" }
      );
      expect(directResult.status, directResult.stderr).toBe(0);
      const parsed = JSON.parse(directResult.stdout.trim()) as {
        message: string;
        causeCode?: string;
      };
      expect(parsed.message).toContain('Install "@playwright/test"');
      expect(parsed.causeCode).toBe("MODULE_NOT_FOUND");
    } finally {
      rmSync(tmpRoot, { force: true, recursive: true });
    }
  });

  it("falls back to localRequire when running outside any project tree", () => {
    const tmpRoot = mkdtempSync(path.join(tmpdir(), "evidence-pw-fallback-"));
    try {
      const subDir = path.join(tmpRoot, "outside", "nested");
      mkdirSync(subDir, { recursive: true });

      const specFile = path.join(subDir, "sample.walk.spec.mts");
      const configFile = path.join(tmpRoot, "playwright.config.mjs");
      writeSingleWalkSpec(specFile, DIST_PLAYWRIGHT);
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(subDir)}, testMatch: "**/*.walk.spec.mts" };\n`
      );

      const result = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "sample.walk.spec.mts", "--list"],
        { cwd: subDir, encoding: "utf8" }
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain("sample.walk.spec.mts:3:1");
      expect(result.stdout).toContain("Total: 1 test in 1 file");
    } finally {
      rmSync(tmpRoot, { force: true, recursive: true });
    }
  });

  it("propagates module initialization errors from cwd @playwright/test instead of falling back to localRequire", () => {
    const tmpRoot = mkdtempSync(path.join(tmpdir(), "evidence-pw-load-err-"));
    try {
      const projectDir = path.join(tmpRoot, "app");
      const subDir = path.join(projectDir, "e2e", "nested");
      const brokenPkgDir = path.join(projectDir, "node_modules", "@playwright", "test");
      mkdirSync(subDir, { recursive: true });
      mkdirSync(brokenPkgDir, { recursive: true });
      writeFileSync(
        path.join(brokenPkgDir, "package.json"),
        '{"name":"@playwright/test","main":"index.js"}\n'
      );
      writeFileSync(
        path.join(brokenPkgDir, "index.js"),
        'require("./missing-transitive-dep-xyz");\n'
      );

      const result = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          [
            `import { walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
            "try {",
            '  walk({ name: "broken", run: () => ({ ok: true }), spec: ["demo.spec.broken"], want: () => ({ ok: true }) });',
            "  process.exit(2);",
            "} catch (err) {",
            "  console.log(JSON.stringify({ message: err.message, code: err.code }));",
            "}",
          ].join("\n"),
        ],
        { cwd: subDir, encoding: "utf8" }
      );
      expect(result.status, result.stderr).toBe(0);
      const parsed = JSON.parse(result.stdout.trim()) as { message: string; code?: string };
      expect(parsed.code).toBe("MODULE_NOT_FOUND");
      expect(parsed.message).toContain("missing-transitive-dep-xyz");
    } finally {
      rmSync(tmpRoot, { force: true, recursive: true });
    }
  });
});
