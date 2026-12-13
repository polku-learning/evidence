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

  it("registers createPlaywrightDialect().walk() tests at the calling spec file and line", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-pw-dialect-loc-"));
    try {
      const specFile = path.join(dir, "dialect.walk.spec.ts");
      const configFile = path.join(dir, "playwright.config.mjs");
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        specFile,
        [
          `import { createPlaywrightDialect } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "const { walk } = createPlaywrightDialect();",
          "",
          "walk({",
          '  name: "dialect walk",',
          "  run: () => ({ ok: true }),",
          '  spec: ["demo.spec.1"],',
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
        ["test", `--config=${configFile}`, "dialect.walk.spec.ts", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(byFile.status).toBe(0);
      expect(byFile.stdout).toContain("dialect.walk.spec.ts:4:1");
      expect(byFile.stdout).toContain("Total: 1 test in 1 file");
      expect(byFile.stdout).not.toContain("dist/playwright.js");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });
});
