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

  it("collects all cases of a multi-case walk() at the caller file:line and excludes dist/playwright.js", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-pw-multi-loc-"));
    try {
      const specFile = path.join(dir, "multi.walk.spec.ts");
      const configFile = path.join(dir, "playwright.config.mjs");
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        specFile,
        [
          `import { walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          "walk({",
          '  cases: ["first", "second"],',
          '  name: "multi walk",',
          "  run: (_ctx, label) => ({ label }),",
          '  spec: ["demo.spec.multi"],',
          "  want: (label) => ({ label }),",
          "});",
          "",
          "walk({",
          '  name: "single walk",',
          "  run: () => ({ ok: true }),",
          '  spec: ["demo.spec.single"],',
          "  want: () => ({ ok: true }),",
          "});",
          "",
        ].join("\n")
      );
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(dir)}, testMatch: "**/*.walk.spec.ts" };\n`
      );

      const byLine = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "multi.walk.spec.ts:3", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(byLine.status).toBe(0);
      expect(byLine.stdout).toContain("multi.walk.spec.ts:3:1");
      expect(byLine.stdout).toContain("[demo.spec.multi] multi walk [case 1]");
      expect(byLine.stdout).toContain("[demo.spec.multi] multi walk [case 2]");
      expect(byLine.stdout).toContain("Total: 2 tests in 1 file");
      expect(byLine.stdout).not.toContain("single walk");
      expect(byLine.stdout).not.toContain("dist/playwright.js");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });

  it("isolates DOM, storage, cookies, and globals across cases and reports failing case index", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-pw-iso-"));
    try {
      const isoSpec = path.join(dir, "isolation.walk.spec.ts");
      const failSpec = path.join(dir, "failure.walk.spec.ts");
      const configFile = path.join(dir, "playwright.config.mjs");
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        isoSpec,
        [
          `import { walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          "walk({",
          '  cases: ["mutate", "observe"],',
          '  name: "isolates browser state per case",',
          "  run: async ({ page }, mode) => {",
          '    await page.route("https://evidence.test/**", async (route) => {',
          '      await route.fulfill({ status: 200, contentType: "text/html", body: "<html><body></body></html>" });',
          "    });",
          '    await page.goto("https://evidence.test/");',
          "    if (mode === \"mutate\") {",
          "      await page.evaluate(() => {",
          '        const el = document.createElement("div");',
          '        el.id = "leaked-node";',
          '        el.textContent = "dirty";',
          "        document.body.appendChild(el);",
          '        (globalThis as Record<string, unknown>).__walkLeaked = "dirty";',
          '        localStorage.setItem("walkLeaked", "dirty");',
          '        document.cookie = "walkLeaked=dirty; path=/";',
          "      });",
          '      return { cookie: "", globalValue: "none", hasNode: false, storage: "none" };',
          "    }",
          "    return await page.evaluate(() => ({",
          "      cookie: document.cookie,",
          '      globalValue: String((globalThis as Record<string, unknown>).__walkLeaked ?? "none"),',
          '      hasNode: document.getElementById("leaked-node") !== null,',
          '      storage: localStorage.getItem("walkLeaked") ?? "none",',
          "    }));",
          "  },",
          '  spec: ["demo.spec.isolation"],',
          '  want: () => ({ cookie: "", globalValue: "none", hasNode: false, storage: "none" }),',
          "});",
          "",
        ].join("\n")
      );
      writeFileSync(
        failSpec,
        [
          `import { walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          "walk({",
          "  cases: [1, 2],",
          '  name: "reports failing case index",',
          "  run: async (_ctx, n) => ({ value: n === 2 ? 999 : n }),",
          '  spec: ["demo.spec.fail"],',
          "  want: (n) => ({ value: n }),",
          "});",
          "",
        ].join("\n")
      );
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(dir)}, testMatch: "**/*.walk.spec.ts", workers: 1 };\n`
      );

      const isoRun = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "isolation.walk.spec.ts", "--reporter=list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      expect(isoRun.status, `${isoRun.stdout}\n${isoRun.stderr}`).toBe(0);
      expect(isoRun.stdout).toContain("[demo.spec.isolation] isolates browser state per case [case 1]");
      expect(isoRun.stdout).toContain("[demo.spec.isolation] isolates browser state per case [case 2]");
      expect(isoRun.stdout).toContain("2 passed");

      const failRun = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "failure.walk.spec.ts", "--reporter=list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      const failOutput = `${failRun.stdout}\n${failRun.stderr}`;
      expect(failRun.status).not.toBe(0);
      expect(failOutput).toContain("[demo.spec.fail] reports failing case index [case 2]");
      expect(failOutput).toContain("1 passed");
      expect(failOutput).toContain("1 failed");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }, 30_000);

  it("throws RangeError synchronously during module load for empty walk() cases without spawning workers", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "evidence-pw-empty-"));
    try {
      const specFile = path.join(dir, "empty.walk.spec.ts");
      const configFile = path.join(dir, "playwright.config.mjs");
      writeFileSync(path.join(dir, "package.json"), '{"type":"module"}\n');
      writeFileSync(
        specFile,
        [
          `import { walk } from ${JSON.stringify(DIST_PLAYWRIGHT)};`,
          "",
          "walk({",
          "  cases: [] as unknown as [number],",
          '  name: "empty cases walk",',
          "  run: (_ctx, n) => ({ n }),",
          '  spec: ["demo.spec.empty"],',
          "  want: (n) => ({ n }),",
          "});",
          "",
        ].join("\n")
      );
      writeFileSync(
        configFile,
        `export default { testDir: ${JSON.stringify(dir)}, testMatch: "**/*.walk.spec.ts" };\n`
      );

      const res = spawnSync(
        PLAYWRIGHT_BIN,
        ["test", `--config=${configFile}`, "empty.walk.spec.ts", "--list"],
        { cwd: ROOT, encoding: "utf8" }
      );
      const output = `${res.stdout}\n${res.stderr}`;
      expect(res.status).not.toBe(0);
      expect(output).toContain("RangeError: walk() cases requires at least 1 item");
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  });
});
