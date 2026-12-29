import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
const PLAYWRIGHT_BIN = path.join(ROOT, "node_modules", ".bin", "playwright");
const DIST_PLAYWRIGHT = path.join(ROOT, "dist", "playwright.js");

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
          `import { walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          "walk({",
          '  name: "first walk",',
          "  run: () => ({ ok: true }),",
          '  spec: ["demo.spec.1"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
          "walk({",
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
      expect(byFile.stdout).toContain("sample.walk.spec.ts:10:1");
      expect(byFile.stdout).toContain("Total: 2 tests in 1 file");
      expect(byFile.stdout).not.toContain("dist/playwright.js");

      const byLine = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "sample.walk.spec.ts:10", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(byLine.status).toBe(0);
      expect(byLine.stdout).toContain("sample.walk.spec.ts:10:1");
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
