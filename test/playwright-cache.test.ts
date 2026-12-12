import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { vi } from "vitest";

import { mintRuntimeBoundary } from "../src/harness.ts";
import { scenario } from "../src/index.ts";

interface FakePlaywright {
  readonly expect: ReturnType<typeof vi.fn>;
  readonly id: string;
  readonly test: ReturnType<typeof vi.fn>;
}

const makeFakePlaywright = (id: string): FakePlaywright => ({
  expect: vi.fn(),
  id,
  test: vi.fn(),
});

const cacheTestBoundary = mintRuntimeBoundary({
  kind: "playwright-cache",
  open: () => ({ ready: true }),
});

const registerDummyWalk = (
  walk: typeof import("../src/playwright.ts").walk,
  name: string
): void => {
  walk({
    name,
    run: () => ({ ok: 1 }),
    spec: ["evidence.playwright.cache"],
    want: () => ({ ok: 1 }),
  });
};

scenario({
  boundary: cacheTestBoundary,
  name: "caches resolved Playwright module per cwd across repeated walk registrations",
  run: async () => {
    const cwdPw = makeFakePlaywright("cwd-pw");
    const localPw = makeFakePlaywright("local-pw");
    const existsSyncMock = vi.fn((_p: string) => true);
    let cwdCreateRequireCalls = 0;
    let cwdResolveCalls = 0;
    let localResolveCalls = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts")) {
        return (specifier: string) => {
          if (specifier !== "@playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
          localResolveCalls += 1;
          return localPw;
        };
      }
      cwdCreateRequireCalls += 1;
      return (specifier: string) => {
        if (specifier !== "@playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
        cwdResolveCalls += 1;
        return cwdPw;
      };
    });

    vi.resetModules();
    vi.doMock("node:fs", () => ({ existsSync: existsSyncMock }));
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.ts");
      for (let i = 0; i < 5; i++) {
        registerDummyWalk(walk, `cached direct test ${i}`);
      }
      return {
        cwdCreateRequireCalls,
        cwdResolveCalls,
        existsSyncCalls: existsSyncMock.mock.calls.length,
        localResolveCalls,
        registeredCount: cwdPw.test.mock.calls.length,
        localRegisteredCount: localPw.test.mock.calls.length,
      };
    } finally {
      vi.doUnmock("node:fs");
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.direct"],
  want: () => ({
    cwdCreateRequireCalls: 1,
    cwdResolveCalls: 1,
    existsSyncCalls: 1,
    localResolveCalls: 0,
    registeredCount: 5,
    localRegisteredCount: 0,
  }),
});

scenario({
  boundary: cacheTestBoundary,
  name: "caches localRequire fallback when cwd manifest is absent or lacks @playwright/test",
  run: async () => {
    const origCwd = process.cwd();
    const dirWithoutManifest = realpathSync(mkdtempSync(path.join(tmpdir(), "evidence-no-pkg-")));
    const dirWithoutPlaywright = realpathSync(mkdtempSync(path.join(tmpdir(), "evidence-no-pw-")));
    writeFileSync(
      path.join(dirWithoutPlaywright, "package.json"),
      JSON.stringify({ name: "no-pw", version: "0.0.0" })
    );

    const localPw = makeFakePlaywright("local-pw");
    const existsSyncMock = vi.fn((p: string) => p === path.join(dirWithoutPlaywright, "package.json"));
    let cwdCreateRequireCalls = 0;
    let cwdThrowCalls = 0;
    let localResolveCalls = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts")) {
        return (_specifier: string) => {
          localResolveCalls += 1;
          return localPw;
        };
      }
      cwdCreateRequireCalls += 1;
      return (_specifier: string) => {
        cwdThrowCalls += 1;
        throw new Error("Cannot find module '@playwright/test'");
      };
    });

    vi.resetModules();
    vi.doMock("node:fs", () => ({ existsSync: existsSyncMock }));
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.ts");

      process.chdir(dirWithoutManifest);
      for (let i = 0; i < 4; i++) {
        registerDummyWalk(walk, `no manifest ${i}`);
      }
      const afterNoManifest = {
        cwdCreateRequireCalls,
        cwdThrowCalls,
        existsSyncCalls: existsSyncMock.mock.calls.length,
        localResolveCalls,
        registeredCount: localPw.test.mock.calls.length,
      };

      process.chdir(dirWithoutPlaywright);
      for (let i = 0; i < 4; i++) {
        registerDummyWalk(walk, `missing dep ${i}`);
      }
      const afterMissingDep = {
        cwdCreateRequireCalls,
        cwdThrowCalls,
        existsSyncCalls: existsSyncMock.mock.calls.length,
        localResolveCalls,
        registeredCount: localPw.test.mock.calls.length,
      };

      return { afterNoManifest, afterMissingDep };
    } finally {
      process.chdir(origCwd);
      rmSync(dirWithoutManifest, { force: true, recursive: true });
      rmSync(dirWithoutPlaywright, { force: true, recursive: true });
      vi.doUnmock("node:fs");
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.fallback"],
  want: () => ({
    afterNoManifest: {
      cwdCreateRequireCalls: 0,
      cwdThrowCalls: 0,
      existsSyncCalls: 1,
      localResolveCalls: 1,
      registeredCount: 4,
    },
    afterMissingDep: {
      cwdCreateRequireCalls: 1,
      cwdThrowCalls: 1,
      existsSyncCalls: 2,
      localResolveCalls: 2,
      registeredCount: 8,
    },
  }),
});

scenario({
  boundary: cacheTestBoundary,
  name: "maintains separate cache entries across process.chdir() and reuses them on return",
  run: async () => {
    const origCwd = process.cwd();
    const dirA = realpathSync(mkdtempSync(path.join(tmpdir(), "evidence-dir-a-")));
    const dirB = realpathSync(mkdtempSync(path.join(tmpdir(), "evidence-dir-b-")));
    const manifestA = path.join(dirA, "package.json");
    writeFileSync(manifestA, JSON.stringify({ name: "pkg-a", version: "0.0.0" }));

    const pwA = makeFakePlaywright("pw-a");
    const pwLocal = makeFakePlaywright("pw-local");
    const existsSyncMock = vi.fn((p: string) => p === manifestA);
    let cwdCreateRequireCalls = 0;
    let localResolveCalls = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr === manifestA) {
        cwdCreateRequireCalls += 1;
        return () => pwA;
      }
      return () => {
        localResolveCalls += 1;
        return pwLocal;
      };
    });

    vi.resetModules();
    vi.doMock("node:fs", () => ({ existsSync: existsSyncMock }));
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.ts");

      process.chdir(dirA);
      registerDummyWalk(walk, "dirA-1");
      registerDummyWalk(walk, "dirA-2");

      process.chdir(dirB);
      registerDummyWalk(walk, "dirB-1");
      registerDummyWalk(walk, "dirB-2");

      process.chdir(dirA);
      registerDummyWalk(walk, "dirA-3");

      return {
        cwdCreateRequireCalls,
        existsSyncCalls: existsSyncMock.mock.calls.length,
        localResolveCalls,
        pwARegistered: pwA.test.mock.calls.length,
        pwLocalRegistered: pwLocal.test.mock.calls.length,
      };
    } finally {
      process.chdir(origCwd);
      rmSync(dirA, { force: true, recursive: true });
      rmSync(dirB, { force: true, recursive: true });
      vi.doUnmock("node:fs");
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.chdir"],
  want: () => ({
    cwdCreateRequireCalls: 1,
    existsSyncCalls: 2,
    localResolveCalls: 1,
    pwARegistered: 3,
    pwLocalRegistered: 2,
  }),
});

scenario({
  boundary: cacheTestBoundary,
  name: "does not cache thrown errors when both cwdManifest and localRequire fail",
  run: async () => {
    const localPw = makeFakePlaywright("local-pw-recovered");
    const existsSyncMock = vi.fn(() => true);
    let attempts = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts")) {
        return () => {
          attempts += 1;
          if (attempts === 1) {
            throw new Error("local @playwright/test missing");
          }
          return localPw;
        };
      }
      return () => {
        throw new Error("cwd @playwright/test missing");
      };
    });

    vi.resetModules();
    vi.doMock("node:fs", () => ({ existsSync: existsSyncMock }));
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.ts");
      let firstError = "";
      try {
        registerDummyWalk(walk, "first-attempt");
      } catch (err) {
        firstError = err instanceof Error ? err.message : String(err);
      }

      // Second call must retry because the first error was not cached.
      registerDummyWalk(walk, "second-attempt");
      // Third call must hit the cache populated by the second call.
      registerDummyWalk(walk, "third-attempt");

      return {
        attempts,
        existsSyncCalls: existsSyncMock.mock.calls.length,
        firstError,
        registeredCount: localPw.test.mock.calls.length,
      };
    } finally {
      vi.doUnmock("node:fs");
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.errors"],
  want: () => ({
    attempts: 2,
    existsSyncCalls: 2,
    firstError: "local @playwright/test missing",
    registeredCount: 2,
  }),
});
