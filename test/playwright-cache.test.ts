import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { vi } from "vitest";
import { mintRuntimeBoundary } from "../src/harness.js";
import { scenario } from "../src/index.js";

const boundary = mintRuntimeBoundary({
  close: () => {},
  kind: "playwright-cache-test",
  open: () => ({}),
});

interface FakePlaywright {
  readonly id: string;
  readonly expect: ReturnType<typeof vi.fn>;
  readonly test: ReturnType<typeof vi.fn>;
}

const makeFakePlaywright = (id: string): FakePlaywright => ({
  expect: vi.fn(),
  id,
  test: vi.fn(),
});

const moduleNotFound = (message: string): Error & { code: string } => {
  const err = new Error(message) as Error & { code: string };
  err.code = "MODULE_NOT_FOUND";
  return err;
};

const makeMockRequire = (
  resolveImpl: (specifier: string) => string,
  loadImpl: (resolved: string) => unknown
) => {
  const fn = ((specifier: string) => loadImpl(specifier)) as ((specifier: string) => unknown) & {
    resolve: (specifier: string) => string;
  };
  fn.resolve = resolveImpl;
  return fn;
};

const registerDummyWalk = (
  walk: typeof import("../src/playwright.js").walk,
  name: string
): void => {
  walk({
    name,
    run: () => ({ ok: 1 }),
    spec: ["evidence.playwright.cache.dummy"],
    want: () => ({ ok: 1 }),
  });
};

scenario({
  boundary,
  name: "caches resolved Playwright module per cwd across repeated walk registrations",
  run: async () => {
    const cwdPw = makeFakePlaywright("cwd-pw");
    const localPw = makeFakePlaywright("local-pw");
    let cwdCreateRequireCalls = 0;
    let cwdResolveCalls = 0;
    let localResolveCalls = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
        return makeMockRequire(
          (specifier) => {
            if (specifier !== "@playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
            localResolveCalls += 1;
            return "local:@playwright/test";
          },
          () => localPw
        );
      }
      cwdCreateRequireCalls += 1;
      return makeMockRequire(
        (specifier) => {
          if (specifier !== "@playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
          cwdResolveCalls += 1;
          return "cwd:@playwright/test";
        },
        () => cwdPw
      );
    });

    vi.resetModules();
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.js");
      for (let i = 0; i < 5; i++) {
        registerDummyWalk(walk, `cached direct test ${i}`);
      }
      return {
        cwdCreateRequireCalls,
        cwdResolveCalls,
        localResolveCalls,
        registeredCount: cwdPw.test.mock.calls.length,
        localRegisteredCount: localPw.test.mock.calls.length,
      };
    } finally {
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.direct"],
  want: () => ({
    cwdCreateRequireCalls: 1,
    cwdResolveCalls: 1,
    localResolveCalls: 0,
    registeredCount: 5,
    localRegisteredCount: 0,
  }),
});

scenario({
  boundary,
  name: "caches localRequire fallback when cwd lacks @playwright/test",
  run: async () => {
    const localPw = makeFakePlaywright("local-pw");
    const originalCwd = process.cwd();
    const dirA = mkdtempSync(path.join(tmpdir(), "evidence-pw-cache-a-"));
    const dirB = mkdtempSync(path.join(tmpdir(), "evidence-pw-cache-b-"));
    let cwdCreateRequireCalls = 0;
    let localResolveCalls = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
        return makeMockRequire(
          (specifier) => {
            if (specifier !== "@playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
            localResolveCalls += 1;
            return "local:@playwright/test";
          },
          () => localPw
        );
      }
      cwdCreateRequireCalls += 1;
      return makeMockRequire(
        () => {
          throw moduleNotFound("Cannot find module '@playwright/test'");
        },
        () => {
          throw new Error("should not load unresolved cwd module");
        }
      );
    });

    vi.resetModules();
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.js");

      process.chdir(dirA);
      for (let i = 0; i < 3; i++) {
        registerDummyWalk(walk, `fallback a ${i}`);
      }
      const afterA = {
        cwdCreateRequireCalls,
        localResolveCalls,
        registeredCount: localPw.test.mock.calls.length,
      };

      process.chdir(dirB);
      for (let i = 0; i < 3; i++) {
        registerDummyWalk(walk, `fallback b ${i}`);
      }
      const afterB = {
        cwdCreateRequireCalls,
        localResolveCalls,
        registeredCount: localPw.test.mock.calls.length,
      };

      return { afterA, afterB };
    } finally {
      process.chdir(originalCwd);
      vi.doUnmock("node:module");
      vi.resetModules();
      rmSync(dirA, { force: true, recursive: true });
      rmSync(dirB, { force: true, recursive: true });
    }
  },
  spec: ["evidence.playwright.cache.fallback"],
  want: () => ({
    afterA: {
      cwdCreateRequireCalls: 1,
      localResolveCalls: 1,
      registeredCount: 3,
    },
    afterB: {
      cwdCreateRequireCalls: 2,
      localResolveCalls: 2,
      registeredCount: 6,
    },
  }),
});

scenario({
  boundary,
  name: "maintains separate cache entries across process.chdir() and reuses them on return",
  run: async () => {
    const pwA = makeFakePlaywright("pw-a");
    const pwB = makeFakePlaywright("pw-b");
    const originalCwd = process.cwd();
    const dirA = mkdtempSync(path.join(tmpdir(), "evidence-pw-chdir-a-"));
    const dirB = mkdtempSync(path.join(tmpdir(), "evidence-pw-chdir-b-"));
    const manifestA = path.join(dirA, "package.json");
    let cwdCreateRequireCalls = 0;
    let resolveACalls = 0;
    let resolveBCalls = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
        return makeMockRequire(
          () => {
            resolveBCalls += 1;
            return "local:@playwright/test";
          },
          () => pwB
        );
      }
      cwdCreateRequireCalls += 1;
      if (targetStr === manifestA) {
        return makeMockRequire(
          () => {
            resolveACalls += 1;
            return "a:@playwright/test";
          },
          () => pwA
        );
      }
      return makeMockRequire(
        () => {
          throw moduleNotFound("Cannot find module '@playwright/test'");
        },
        () => {
          throw new Error("should not load unresolved cwd module");
        }
      );
    });

    vi.resetModules();
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.js");

      process.chdir(dirA);
      registerDummyWalk(walk, "chdir a1");
      registerDummyWalk(walk, "chdir a2");

      process.chdir(dirB);
      registerDummyWalk(walk, "chdir b1");
      registerDummyWalk(walk, "chdir b2");

      process.chdir(dirA);
      registerDummyWalk(walk, "chdir a3");

      return {
        cwdCreateRequireCalls,
        resolveACalls,
        resolveBCalls,
        registeredA: pwA.test.mock.calls.length,
        registeredB: pwB.test.mock.calls.length,
      };
    } finally {
      process.chdir(originalCwd);
      vi.doUnmock("node:module");
      vi.resetModules();
      rmSync(dirA, { force: true, recursive: true });
      rmSync(dirB, { force: true, recursive: true });
    }
  },
  spec: ["evidence.playwright.cache.chdir"],
  want: () => ({
    cwdCreateRequireCalls: 2,
    resolveACalls: 1,
    resolveBCalls: 1,
    registeredA: 3,
    registeredB: 2,
  }),
});

scenario({
  boundary,
  name: "does not cache thrown errors when both cwdRequire and localRequire fail",
  run: async () => {
    const recoveredPw = makeFakePlaywright("recovered-pw");
    let attempts = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
        return makeMockRequire(
          () => {
            attempts += 1;
            if (attempts === 1) throw moduleNotFound("local @playwright/test missing");
            return "local:@playwright/test";
          },
          () => recoveredPw
        );
      }
      return makeMockRequire(
        () => {
          throw moduleNotFound("cwd @playwright/test missing");
        },
        () => {
          throw new Error("should not load unresolved cwd module");
        }
      );
    });

    vi.resetModules();
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.js");

      let firstThrew = false;
      try {
        registerDummyWalk(walk, "first attempt fails");
      } catch {
        firstThrew = true;
      }

      registerDummyWalk(walk, "second attempt recovers");
      registerDummyWalk(walk, "third attempt hits cache");

      return {
        attempts,
        firstThrew,
        registeredCount: recoveredPw.test.mock.calls.length,
      };
    } finally {
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.errors"],
  want: () => ({
    attempts: 2,
    firstThrew: true,
    registeredCount: 2,
  }),
});
