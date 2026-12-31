import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runInThisContext } from "node:vm";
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
      if (targetStr.endsWith("package.json")) {
        cwdCreateRequireCalls += 1;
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
      if (targetStr.endsWith("package.json")) {
        cwdCreateRequireCalls += 1;
      }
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

const registerDummyWalkFromFilename = (
  walk: typeof import("../src/playwright.js").walk,
  filename: string,
  name: string
): void => {
  const invoke = runInThisContext(
    `(function invokeWalk(walkFn, testName) {
      walkFn({
        name: testName,
        run: () => ({ ok: 1 }),
        spec: ["evidence.playwright.cache.vm"],
        want: () => ({ ok: 1 }),
      });
    })`,
    { filename }
  ) as (walkFn: typeof import("../src/playwright.js").walk, testName: string) => void;
  invoke(walk, name);
};

scenario({
  boundary,
  name: "resolves and caches @playwright/test per caller directory independently under the same cwd",
  run: async () => {
    const pwA = makeFakePlaywright("pkg-a-pw");
    const pwB = makeFakePlaywright("pkg-b-pw");
    const cwdPw = makeFakePlaywright("cwd-pw");
    const callerTargets: string[] = [];
    let cwdCalls = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
        return makeMockRequire(
          () => {
            throw moduleNotFound("local missing");
          },
          () => {
            throw new Error("should not load local");
          }
        );
      }
      if (targetStr.endsWith("package.json")) {
        cwdCalls += 1;
        return makeMockRequire(
          () => "cwd:@playwright/test",
          () => cwdPw
        );
      }
      callerTargets.push(targetStr);
      if (targetStr.includes("/packages/web/")) {
        return makeMockRequire(
          () => "web:@playwright/test",
          () => pwA
        );
      }
      if (targetStr.includes("/packages/admin/")) {
        return makeMockRequire(
          () => "admin:@playwright/test",
          () => pwB
        );
      }
      return makeMockRequire(
        () => {
          throw moduleNotFound("caller missing");
        },
        () => {
          throw new Error("should not load missing caller");
        }
      );
    });

    vi.resetModules();
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.js");
      registerDummyWalkFromFilename(walk, "/monorepo/packages/web/e2e/first.spec.ts", "web 1");
      registerDummyWalkFromFilename(walk, "/monorepo/packages/web/e2e/second.spec.ts", "web 2");
      registerDummyWalkFromFilename(walk, "/monorepo/packages/admin/e2e/first.spec.ts", "admin 1");
      registerDummyWalkFromFilename(walk, "/monorepo/packages/admin/e2e/first.spec.ts", "admin 2");

      return {
        callerTargets,
        cwdCalls,
        registeredA: pwA.test.mock.calls.length,
        registeredB: pwB.test.mock.calls.length,
        registeredCwd: cwdPw.test.mock.calls.length,
      };
    } finally {
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.caller-dir"],
  want: () => ({
    callerTargets: [
      "/monorepo/packages/web/e2e/first.spec.ts",
      "/monorepo/packages/admin/e2e/first.spec.ts",
    ],
    cwdCalls: 0,
    registeredA: 2,
    registeredB: 2,
    registeredCwd: 0,
  }),
});

scenario({
  boundary,
  name: "skips redundant cwd resolution when callerDir equals cwd and isolates cache across process.chdir()",
  run: async () => {
    const originalCwd = process.cwd();
    const dirA = mkdtempSync(path.join(tmpdir(), "evidence-pw-caller-chdir-a-"));
    const dirB = mkdtempSync(path.join(tmpdir(), "evidence-pw-caller-chdir-b-"));
    const pwB = makeFakePlaywright("pw-dir-b");
    const localPw = makeFakePlaywright("local-pw");
    const seenTargets: string[] = [];

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
        return makeMockRequire(
          () => "local:@playwright/test",
          () => localPw
        );
      }
      seenTargets.push(targetStr);
      if (targetStr === path.join(dirB, "package.json")) {
        return makeMockRequire(
          () => "dirB:@playwright/test",
          () => pwB
        );
      }
      return makeMockRequire(
        () => {
          throw moduleNotFound("missing @playwright/test");
        },
        () => {
          throw new Error("should not load missing");
        }
      );
    });

    vi.resetModules();
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.js");
      const specInA = path.join(dirA, "same-dir.spec.ts");

      // When cwd === callerDir (dirA), cwdRequire(dirA/package.json) is skipped; falls through to localRequire.
      process.chdir(dirA);
      registerDummyWalkFromFilename(walk, specInA, "in dirA 1");
      registerDummyWalkFromFilename(walk, specInA, "in dirA 2");

      // After chdir to dirB, cache key changes so dirB/package.json is queried and resolves pwB.
      process.chdir(dirB);
      registerDummyWalkFromFilename(walk, specInA, "in dirB 1");
      registerDummyWalkFromFilename(walk, specInA, "in dirB 2");

      // Returning to dirA hits the original cached localPw entry without extra createRequire calls.
      process.chdir(dirA);
      registerDummyWalkFromFilename(walk, specInA, "in dirA 3");

      return {
        registeredB: pwB.test.mock.calls.length,
        registeredLocal: localPw.test.mock.calls.length,
        seenTargetNames: seenTargets.map((t) => path.basename(t)),
      };
    } finally {
      process.chdir(originalCwd);
      vi.doUnmock("node:module");
      vi.resetModules();
      rmSync(dirA, { force: true, recursive: true });
      rmSync(dirB, { force: true, recursive: true });
    }
  },
  spec: ["evidence.playwright.cache.caller-chdir"],
  want: () => ({
    registeredB: 2,
    registeredLocal: 3,
    seenTargetNames: ["same-dir.spec.ts", "same-dir.spec.ts", "package.json"],
  }),
});

scenario({
  boundary,
  name: "normalizes file:// URLs and Windows paths, ignores non-filesystem frames, and rethrows non-MODULE_NOT_FOUND errors without caching",
  run: async () => {
    const fileUrlPw = makeFakePlaywright("file-url-pw");
    const winPw = makeFakePlaywright("win-pw");
    const cwdPw = makeFakePlaywright("cwd-pw");
    const receivedCallerTargets: string[] = [];
    let cwdCalls = 0;
    let nonNotFoundAttempts = 0;

    const createRequireMock = vi.fn((target: string | URL) => {
      const targetStr = String(target);
      if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
        return makeMockRequire(
          () => {
            throw moduleNotFound("local missing");
          },
          () => {
            throw new Error("should not load local");
          }
        );
      }
      if (targetStr.endsWith("package.json")) {
        cwdCalls += 1;
        return makeMockRequire(
          () => "cwd:@playwright/test",
          () => cwdPw
        );
      }
      receivedCallerTargets.push(targetStr);
      if (targetStr === "/monorepo/packages/url/e2e/url.spec.ts") {
        return makeMockRequire(
          () => "url:@playwright/test",
          () => fileUrlPw
        );
      }
      if (targetStr === "C:\\repo\\packages\\web\\win.spec.ts") {
        return makeMockRequire(
          () => "win:@playwright/test",
          () => winPw
        );
      }
      if (targetStr === "/monorepo/packages/broken/broken.spec.ts") {
        return makeMockRequire(
          () => {
            nonNotFoundAttempts += 1;
            if (nonNotFoundAttempts === 1) {
              const err = new Error("permission denied") as Error & { code: string };
              err.code = "EACCES";
              throw err;
            }
            return "recovered:@playwright/test";
          },
          () => fileUrlPw
        );
      }
      return makeMockRequire(
        () => {
          throw moduleNotFound("missing");
        },
        () => {
          throw new Error("should not load");
        }
      );
    });

    vi.resetModules();
    vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

    try {
      const { walk } = await import("../src/playwright.js");
      const originalPrepare = Error.prepareStackTrace;
      const originalLimit = Error.stackTraceLimit;

      // file:// URL is converted via fileURLToPath
      registerDummyWalkFromFilename(walk, "file:///monorepo/packages/url/e2e/url.spec.ts", "url test");

      // Windows drive path is preserved intact
      registerDummyWalkFromFilename(walk, "C:\\repo\\packages\\web\\win.spec.ts", "win test");

      // Non-filesystem frames are ignored and fall back to cwd (and share the empty-callerDir cache entry)
      for (const virtualName of ["", "node:internal/test", "eval", "virtual:bundle"]) {
        registerDummyWalkFromFilename(walk, virtualName, `virtual ${virtualName}`);
      }

      // Non-MODULE_NOT_FOUND error propagates immediately without falling back to cwd and is not cached
      let propagatedCode = "";
      try {
        registerDummyWalkFromFilename(walk, "/monorepo/packages/broken/broken.spec.ts", "broken 1");
      } catch (err) {
        propagatedCode = (err as { code?: string }).code ?? "";
      }
      registerDummyWalkFromFilename(walk, "/monorepo/packages/broken/broken.spec.ts", "broken 2");

      return {
        cwdCalls,
        nonNotFoundAttempts,
        prepareRestored: Error.prepareStackTrace === originalPrepare,
        limitRestored: Error.stackTraceLimit === originalLimit,
        propagatedCode,
        receivedCallerTargets,
        registeredCwd: cwdPw.test.mock.calls.length,
        registeredFileUrl: fileUrlPw.test.mock.calls.length,
        registeredWin: winPw.test.mock.calls.length,
      };
    } finally {
      vi.doUnmock("node:module");
      vi.resetModules();
    }
  },
  spec: ["evidence.playwright.cache.normalize-and-errors"],
  want: () => ({
    cwdCalls: 1,
    limitRestored: true,
    nonNotFoundAttempts: 2,
    prepareRestored: true,
    propagatedCode: "EACCES",
    receivedCallerTargets: [
      "/monorepo/packages/url/e2e/url.spec.ts",
      "C:\\repo\\packages\\web\\win.spec.ts",
      "/monorepo/packages/broken/broken.spec.ts",
      "/monorepo/packages/broken/broken.spec.ts",
    ],
    registeredCwd: 4,
    registeredFileUrl: 2,
    registeredWin: 1,
  }),
});

scenario({
  boundary,
  name: "falls back to process.argv[1] and .bin/playwright symlink realpath when stack frames lack a runner, isolating cache per runnerFile",
  run: async () => {
    const tmpRoot = mkdtempSync(path.join(tmpdir(), "evidence-pw-argv-"));
    const originalArgv1 = process.argv[1];
    try {
      const cliDir = path.join(tmpRoot, "node_modules", "@playwright", "test");
      const binDir = path.join(tmpRoot, "node_modules", ".bin");
      mkdirSync(cliDir, { recursive: true });
      mkdirSync(binDir, { recursive: true });
      const cliFile = path.join(cliDir, "cli.js");
      writeFileSync(cliFile, "// fake cli\n");
      const binSymlink = path.join(binDir, "playwright");
      symlinkSync(path.join("..", "@playwright", "test", "cli.js"), binSymlink);
      const cliRealPath = realpathSync(cliFile);

      const workerPath = "/monorepo/packages/web/node_modules/playwright/lib/common/process.js";
      const cliPw = makeFakePlaywright("cli-pw");
      const workerPw = makeFakePlaywright("worker-pw");
      const callerPw = makeFakePlaywright("caller-pw");
      let cliRunnerLoads = 0;
      let workerRunnerLoads = 0;

      const createRequireMock = vi.fn((target: string | URL) => {
        const targetStr = String(target);
        if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
          return makeMockRequire(
            () => {
              throw moduleNotFound("local missing");
            },
            () => {
              throw new Error("should not load local");
            }
          );
        }
        if (targetStr === cliRealPath) {
          return makeMockRequire(
            () => {
              throw new Error("unexpected resolve on cli runner");
            },
            (specifier) => {
              if (specifier !== "playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
              cliRunnerLoads += 1;
              return cliPw;
            }
          );
        }
        if (targetStr === workerPath) {
          return makeMockRequire(
            () => {
              throw new Error("unexpected resolve on worker runner");
            },
            (specifier) => {
              if (specifier !== "playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
              workerRunnerLoads += 1;
              return workerPw;
            }
          );
        }
        return makeMockRequire(
          () => "caller:@playwright/test",
          () => callerPw
        );
      });

      vi.resetModules();
      vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

      try {
        const { walk } = await import("../src/playwright.js");
        const specPath = "/monorepo/packages/web/e2e/tla.spec.ts";

        // .bin/playwright symlink resolves via realpathSync to cliRealPath and caches per runnerFile.
        process.argv[1] = binSymlink;
        registerDummyWalkFromFilename(walk, specPath, "symlink 1");
        registerDummyWalkFromFilename(walk, specPath, "symlink 2");

        // Changing process.argv[1] to a different runner produces a distinct cache entry.
        process.argv[1] = workerPath;
        registerDummyWalkFromFilename(walk, specPath, "worker 1");
        registerDummyWalkFromFilename(walk, specPath, "worker 2");

        // Returning to the first runner hits the original cached entry.
        process.argv[1] = binSymlink;
        registerDummyWalkFromFilename(walk, specPath, "symlink 3");

        return {
          cliRunnerLoads,
          workerRunnerLoads,
          registeredCli: cliPw.test.mock.calls.length,
          registeredWorker: workerPw.test.mock.calls.length,
          registeredCaller: callerPw.test.mock.calls.length,
        };
      } finally {
        vi.doUnmock("node:module");
        vi.resetModules();
      }
    } finally {
      if (originalArgv1 === undefined) {
        process.argv.splice(1, 1);
      } else {
        process.argv[1] = originalArgv1;
      }
      rmSync(tmpRoot, { force: true, recursive: true });
    }
  },
  spec: ["evidence.playwright.cache.process-argv-fallback"],
  want: () => ({
    cliRunnerLoads: 1,
    workerRunnerLoads: 1,
    registeredCli: 3,
    registeredWorker: 2,
    registeredCaller: 0,
  }),
});

scenario({
  boundary,
  name: "falls back to unambiguous localRequire.cache runner and ignores ambiguous or missing .cache",
  run: async () => {
    const originalArgv1 = process.argv[1];
    process.argv[1] = "/tmp/custom-non-playwright-launcher.mjs";

    const runWithCache = async (cache: Record<string, unknown> | undefined) => {
      const runnerPw = makeFakePlaywright("cache-runner-pw");
      const callerPw = makeFakePlaywright("caller-pw");
      const loadedRunnerTargets: string[] = [];

      const createRequireMock = vi.fn((target: string | URL) => {
        const targetStr = String(target);
        if (targetStr.startsWith("file://") || targetStr.endsWith("playwright.ts") || targetStr.endsWith("playwright.js")) {
          const mockReq = makeMockRequire(
            () => {
              throw moduleNotFound("local missing");
            },
            () => {
              throw new Error("should not load local");
            }
          ) as ReturnType<typeof makeMockRequire> & { cache?: Record<string, unknown> };
          if (cache !== undefined) {
            mockReq.cache = cache;
          }
          return mockReq;
        }
        if (targetStr.includes("/node_modules/@playwright/test/") || targetStr.includes("/node_modules/playwright/")) {
          loadedRunnerTargets.push(targetStr);
          return makeMockRequire(
            () => {
              throw new Error("unexpected resolve on cache runner");
            },
            (specifier) => {
              if (specifier !== "playwright/test") throw new Error(`unexpected specifier: ${specifier}`);
              return runnerPw;
            }
          );
        }
        return makeMockRequire(
          () => "caller:@playwright/test",
          () => callerPw
        );
      });

      vi.resetModules();
      vi.doMock("node:module", () => ({ createRequire: createRequireMock }));

      try {
        const { walk } = await import("../src/playwright.js");
        registerDummyWalkFromFilename(walk, "/monorepo/test-helpers.ts", "cache fallback walk");
        return {
          loadedRunnerTargets,
          registeredRunner: runnerPw.test.mock.calls.length,
          registeredCaller: callerPw.test.mock.calls.length,
        };
      } finally {
        vi.doUnmock("node:module");
        vi.resetModules();
      }
    };

    try {
      const unambiguous = await runWithCache({
        "/monorepo/node_modules/fast-check/lib/index.js": {},
        "/monorepo/packages/web/node_modules/@playwright/test/cli.js": {},
        "/monorepo/packages/web/node_modules/playwright/lib/runner/testRunner.js": {},
      });
      const ambiguous = await runWithCache({
        "/monorepo/node_modules/playwright/lib/runner/testRunner.js": {},
        "/monorepo/packages/web/node_modules/playwright/lib/runner/testRunner.js": {},
      });
      const missingCache = await runWithCache(undefined);

      return { unambiguous, ambiguous, missingCache };
    } finally {
      if (originalArgv1 === undefined) {
        process.argv.splice(1, 1);
      } else {
        process.argv[1] = originalArgv1;
      }
    }
  },
  spec: ["evidence.playwright.cache.require-cache-fallback"],
  want: () => ({
    unambiguous: {
      loadedRunnerTargets: ["/monorepo/packages/web/node_modules/@playwright/test/cli.js"],
      registeredRunner: 1,
      registeredCaller: 0,
    },
    ambiguous: {
      loadedRunnerTargets: [],
      registeredRunner: 0,
      registeredCaller: 1,
    },
    missingCache: {
      loadedRunnerTargets: [],
      registeredRunner: 0,
      registeredCaller: 1,
    },
  }),
});
