import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import * as fc from "fast-check";
import { arb, property, scenario } from "@polku/evidence";
import { mintRuntimeBoundary } from "@polku/evidence/harness";
import { walk } from "@polku/evidence/playwright";

interface RegisteredTest {
  readonly fn: (fixtures: { readonly page: unknown }, testInfo: unknown) => Promise<void>;
  readonly title: string;
}

interface ExpectCall {
  readonly messageOrOptions: unknown;
  readonly target: unknown;
}

interface StubPlaywrightModule {
  readonly expectCalls: ExpectCall[];
  readonly registered: RegisteredTest[];
  readonly timeouts: number[];
}

const STUB_PLAYWRIGHT_SOURCE = `
const registered = [];
const expectCalls = [];
const timeouts = [];

function test(title, fn) {
  registered.push({ title, fn });
}
test.describe = function describe(fn) {
  fn();
};
test.setTimeout = function setTimeout(ms) {
  timeouts.push(ms);
};

function expect(target, messageOrOptions) {
  expectCalls.push({ target, messageOrOptions });
  return {
    target,
    messageOrOptions,
    async toBeVisible() {
      return "visible";
    },
    async toHaveURL() {
      return "url-ok";
    },
  };
}

module.exports = { test, expect, registered, expectCalls, timeouts };
`;

const withTempCwd = async <T>(
  setup: (dir: string) => void,
  fn: (dir: string) => T | Promise<T>
): Promise<T> => {
  const prevCwd = process.cwd();
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "evidence-playwright-test-"));
  try {
    setup(tmpDir);
    process.chdir(tmpDir);
    return await fn(tmpDir);
  } finally {
    process.chdir(prevCwd);
    rmSync(tmpDir, { force: true, recursive: true });
  }
};

const setupStubPlaywright = (dir: string): void => {
  writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "stub-host", private: true }));
  const pkgDir = path.join(dir, "node_modules", "@playwright", "test");
  mkdirSync(pkgDir, { recursive: true });
  writeFileSync(
    path.join(pkgDir, "package.json"),
    JSON.stringify({ main: "index.cjs", name: "@playwright/test" })
  );
  writeFileSync(path.join(pkgDir, "index.cjs"), STUB_PLAYWRIGHT_SOURCE);
};

const loadStubModule = (dir: string): StubPlaywrightModule =>
  createRequire(path.join(dir, "package.json"))("@playwright/test") as StubPlaywrightModule;

const walkFromEval = new Function(
  "walkFn",
  "return function walkFromEval(options) { return walkFn(options); };"
)(walk) as typeof walk;

const captureSyncError = (fn: () => void): { readonly message: string; readonly name: string } => {
  try {
    fn();
    return { message: "", name: "" };
  } catch (err) {
    return {
      message: err instanceof Error ? err.message : String(err),
      name: err instanceof Error ? err.name : "unknown",
    };
  }
};

const captureAsyncError = async (
  fn: () => Promise<void>
): Promise<{ readonly message: string; readonly name: string }> => {
  try {
    await fn();
    return { message: "", name: "" };
  } catch (err) {
    return {
      message: err instanceof Error ? err.message : String(err),
      name: err instanceof Error ? err.name : "unknown",
    };
  }
};

const playwrightRuntimeBoundary = mintRuntimeBoundary({
  kind: "playwright-stub-env",
  open: () => ({ ready: true }),
});

property({
  cases: [
    {
      expectedMessage: "walk() requires a non-empty spec array",
      options: { name: "valid", run: () => ({ ok: 1 }), spec: [], want: () => ({ ok: 1 }) },
    },
    {
      expectedMessage: "walk() spec entries must be non-empty strings",
      options: { name: "valid", run: () => ({ ok: 1 }), spec: ["   "], want: () => ({ ok: 1 }) },
    },
    {
      expectedMessage: "walk() requires a non-empty name",
      options: { name: "   ", run: () => ({ ok: 1 }), spec: ["walk.spec"], want: () => ({ ok: 1 }) },
    },
  ],
  name: "validates walk header before loading Playwright",
  run: (entry) => {
    const rawWalk = walk as unknown as (options: Record<string, unknown>) => void;
    return captureSyncError(() => {
      rawWalk(entry.options);
    });
  },
  spec: ["evidence.playwright.header"],
  want: (entry) => ({
    message: entry.expectedMessage,
    name: "TypeError",
  }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  cases: [
    { hasManifest: true, mode: "manifest-without-playwright" },
    { hasManifest: false, mode: "no-manifest" },
  ],
  name: "falls back to localRequire(@playwright/test) when CWD lacks @playwright/test",
  run: async (_world, item) =>
    withTempCwd(
      (dir) => {
        if (item.hasManifest) {
          writeFileSync(
            path.join(dir, "package.json"),
            JSON.stringify({ name: "no-playwright-host", private: true })
          );
        }
      },
      () => {
        const err = captureSyncError(() => {
          walk({
            name: "fallback check",
            run: () => ({ ok: 1 }),
            spec: ["evidence.playwright.fallback"],
            want: () => ({ ok: 1 }),
          });
        });
        return {
          fellBackToRealPlaywright: err.message.includes("Playwright Test did not expect test()"),
          mode: item.mode,
        };
      }
    ),
  spec: ["evidence.playwright.load-fallback"],
  want: (item) => ({
    fellBackToRealPlaywright: true,
    mode: item.mode,
  }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  name: "resolves CWD @playwright/test, forwards dom/page/scoped testInfo/timeout, and blocks outcome controls",
  run: async () =>
    withTempCwd(setupStubPlaywright, async (dir) => {
      const stub = loadStubModule(dir);
      const fakePage = { id: "page-1" };
      const attached: string[] = [];
      let failCalls = 0;
      let skipCalls = 0;
      const fakeTestInfo = {
        annotations: [{ description: "note", type: "info" }],
        attach: async (name: string) => {
          attached.push(name);
        },
        attachments: [],
        expectedStatus: "passed",
        fail: () => {
          failCalls += 1;
        },
        fixme: () => {
          skipCalls += 1;
        },
        outputDir: "/out",
        outputPath: (...segments: string[]) => ["/out", ...segments].join("/"),
        retry: 0,
        setTimeout: () => {},
        skip: () => {
          skipCalls += 1;
        },
        slow: () => {},
        snapshotPath: (name: string) => `/snap/${name}`,
        testId: "test-1",
        timeout: 45_000,
        title: "single walk title",
      };

      let observedSamePage = false;
      let observedDifferentTestInfo = false;
      let testInfoFrozen = false;
      let omittedKeysAbsent = false;
      let mutateExpectedStatusThrew = false;
      let observedTitle = "";
      let observedOutputPath = "";
      let observedSnapshotPath = "";
      let domResults: string[] = [];

      walkFromEval({
        name: "  single walk test  ",
        run: async ({ dom, page, testInfo }) => {
          observedSamePage = page === (fakePage as unknown);
          observedDifferentTestInfo = testInfo !== (fakeTestInfo as unknown);
          testInfoFrozen = Object.isFrozen(testInfo);
          omittedKeysAbsent = [
            "duration",
            "error",
            "errors",
            "expectedStatus",
            "fail",
            "fixme",
            "fn",
            "setTimeout",
            "skip",
            "slow",
            "snapshotSuffix",
            "status",
          ].every((key) => !(key in testInfo));
          observedTitle = testInfo.title;
          observedOutputPath = testInfo.outputPath("trace.zip");
          observedSnapshotPath = testInfo.snapshotPath("home.png");
          await testInfo.attach("report");
          try {
            (testInfo as unknown as Record<string, unknown>)["expectedStatus"] = "failed";
          } catch {
            mutateExpectedStatusThrew = true;
          }
          const first = await dom(page).toHaveURL(/example/u);
          const second = await dom(page, "custom msg").toHaveURL(/example/u);
          const third = await dom(page, { message: "opt msg" }).toHaveURL(/example/u);
          domResults = [String(first), String(second), String(third)];
          return { route: "/home", status: 200 };
        },
        spec: ["  walk.one  ", "walk.two"],
        timeout: 45_000,
        want: () => ({ route: "/home", status: 200 }),
      });

      walkFromEval({
        name: "mismatch cannot be masked by testInfo.fail",
        run: async ({ testInfo }) => {
          const raw = testInfo as unknown as {
            fail?: (condition?: boolean, description?: string) => void;
            skip?: () => void;
          };
          raw.fail?.(true, "known issue");
          raw.skip?.();
          return { value: 0 as number };
        },
        spec: ["walk.mismatch"],
        want: () => ({ value: 1 }),
      });

      const entry = stub.registered[0];
      const mismatchEntry = stub.registered[1];
      if (!entry || !mismatchEntry) return { registeredCount: 0 };
      await entry.fn({ page: fakePage }, fakeTestInfo);

      let mismatchThrew = false;
      try {
        await mismatchEntry.fn({ page: fakePage }, fakeTestInfo);
      } catch (error) {
        mismatchThrew = error instanceof Error && error.message.includes("Evidence mismatch");
      }

      return {
        attached,
        domCallArgs: stub.expectCalls.map((call) => ({
          messageOrOptions: call.messageOrOptions ?? null,
          sameTarget: call.target === fakePage,
        })),
        domResults,
        expectedStatusUnchanged: fakeTestInfo.expectedStatus === "passed",
        failCalls,
        mismatchThrew,
        mutateExpectedStatusThrew,
        observedDifferentTestInfo,
        observedOutputPath,
        observedSamePage,
        observedSnapshotPath,
        observedTitle,
        omittedKeysAbsent,
        registeredCount: stub.registered.length,
        skipCalls,
        testInfoFrozen,
        timeouts: [...stub.timeouts],
        title: entry.title,
      };
    }),
  spec: ["evidence.playwright.single"],
  want: () => ({
    attached: ["report"],
    domCallArgs: [
      { messageOrOptions: null, sameTarget: true },
      { messageOrOptions: "custom msg", sameTarget: true },
      { messageOrOptions: { message: "opt msg" }, sameTarget: true },
    ],
    domResults: ["url-ok", "url-ok", "url-ok"],
    expectedStatusUnchanged: true,
    failCalls: 0,
    mismatchThrew: true,
    mutateExpectedStatusThrew: true,
    observedDifferentTestInfo: true,
    observedOutputPath: "/out/trace.zip",
    observedSamePage: true,
    observedSnapshotPath: "/snap/home.png",
    observedTitle: "single walk title",
    omittedKeysAbsent: true,
    registeredCount: 2,
    skipCalls: 0,
    testInfoFrozen: true,
    timeouts: [45_000],
    title: "[walk.one, walk.two] single walk test",
  }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  name: "skips setTimeout when timeout is omitted and registers isolated per-case tests in order",
  run: async () =>
    withTempCwd(setupStubPlaywright, async (dir) => {
      const stub = loadStubModule(dir);
      const visited: string[] = [];

      walkFromEval({
        cases: ["/first", "/second", "/third"],
        name: "iterates cases",
        run: async (_ctx, route) => {
          visited.push(route);
          return { path: route, segments: route.length };
        },
        spec: ["evidence.playwright.cases"],
        want: (route) => ({ path: route, segments: route.length }),
      });

      for (const entry of stub.registered) {
        await entry.fn({ page: { id: "page-2" } }, { setTimeout: () => {} });
      }

      return {
        timeouts: [...stub.timeouts],
        titles: stub.registered.map((entry) => entry.title),
        visited,
      };
    }),
  spec: ["evidence.playwright.cases"],
  want: () => ({
    timeouts: [],
    titles: [
      "[evidence.playwright.cases] iterates cases [case 1]",
      "[evidence.playwright.cases] iterates cases [case 2]",
      "[evidence.playwright.cases] iterates cases [case 3]",
    ],
    visited: ["/first", "/second", "/third"],
  }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  name: "finite walk isolates caller-owned replayable command fixtures",
  run: async () =>
    withTempCwd(setupStubPlaywright, async (dir) => {
      const stub = loadStubModule(dir);
      const increment = {
        check: () => true,
        run(model: { count: number }, real: { count: number }) {
          model.count++;
          real.count++;
        },
        toString: () => "increment",
      };
      const commands = fc.sample(
        arb.commands([fc.constant(increment)], { maxCommands: 8 }),
        { seed: 124, numRuns: 20 }
      ).find((item) => [...item].length > 0);
      if (commands === undefined) throw new Error("Expected finite command fixture");
      const before = commands.toString();
      walkFromEval({
        cases: [commands],
        name: "finite command walk",
        run: (_ctx, input) => {
          const model = { count: 0 };
          const real = { count: 0 };
          arb.modelRun(() => ({ model, real }), input);
          return { count: real.count };
        },
        spec: ["evidence.playwright.finite-replayables"],
        want: (input) => ({ count: [...input].length }),
      });
      const registered = stub.registered[0];
      if (registered === undefined) throw new Error("Expected finite walk registration");
      await registered.fn({ page: {} }, {});
      return { registered: stub.registered.length, originalUnchanged: commands.toString() === before };
    }),
  spec: ["evidence.playwright.finite-replayables"],
  want: () => ({ registered: 1, originalUnchanged: true }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  name: "throws RangeError eagerly when walk() cases is empty at runtime",
  run: async () =>
    withTempCwd(setupStubPlaywright, () => {
      const rawWalk = walk as unknown as (options: Record<string, unknown>) => void;
      return captureSyncError(() => {
        rawWalk({
          cases: [],
          name: "empty cases",
          run: () => ({ ok: 1 }),
          spec: ["evidence.playwright.empty-cases"],
          want: () => ({ ok: 1 }),
        });
      });
    }),
  spec: ["evidence.playwright.empty-cases"],
  want: () => ({
    message: "walk() cases requires at least 1 item",
    name: "RangeError",
  }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  cases: [
    { kind: "single" as const },
    { kind: "cases" as const },
  ],
  name: "surfaces structural diff errors when walk run and want disagree",
  run: async (_world, item) =>
    withTempCwd(setupStubPlaywright, async (dir) => {
      const stub = loadStubModule(dir);

      if (item.kind === "single") {
        const actualStatus: number = 500;
        walkFromEval({
          name: "single mismatch",
          run: () => ({ status: actualStatus }),
          spec: ["evidence.playwright.diff"],
          want: () => ({ status: 200 }),
        });
      } else {
        walkFromEval({
          cases: ["/ok", "/broken"],
          name: "cases mismatch",
          run: (_ctx, route) => ({ status: route === "/ok" ? 200 : 404 }),
          spec: ["evidence.playwright.diff"],
          want: () => ({ status: 200 }),
        });
      }

      const entry = item.kind === "single" ? stub.registered[0] : stub.registered[1];
      if (!entry) return { hasDiff: false, hasInput: false, kind: item.kind };
      const err = await captureAsyncError(() =>
        entry.fn({ page: {} }, { setTimeout: () => {} })
      );

      return {
        hasDiff:
          item.kind === "single"
            ? err.message.includes(".status: expected 200, received 500")
            : err.message.includes(".status: expected 200, received 404"),
        hasInput: err.message.includes("Input: '/broken'"),
        kind: item.kind,
      };
    }),
  spec: ["evidence.playwright.diff"],
  want: (item) => ({
    hasDiff: true,
    hasInput: item.kind === "cases",
    kind: item.kind,
  }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  cases: [
    { kind: "single" as const },
    { kind: "cases" as const },
  ],
  name: "rejects one-shot throwingThenable returned from walk() want() with SyncOnlyError without re-reading or unhandled rejection",
  run: async (_world, item) =>
    withTempCwd(setupStubPlaywright, async (dir) => {
      const stub = loadStubModule(dir);
      let wantCalls = 0;
      let thenAccess = 0;
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown): void => {
        unhandled.push(reason);
      };
      process.on("unhandledRejection", onUnhandled);
      const createThrowingThenable = (): unknown => ({
        get then() {
          thenAccess += 1;
          if (thenAccess === 1) {
            return () => {
              throw new Error("then threw");
            };
          }
          throw new Error("getter threw");
        },
      });
      try {
        if (item.kind === "single") {
          walkFromEval({
            name: "single throwing thenable want",
            run: () => ({ value: 1 }),
            spec: ["evidence.playwright.sync-only"],
            want: (() => {
              wantCalls += 1;
              return createThrowingThenable();
            }) as unknown as () => { readonly value: number },
          });
        } else {
          walkFromEval({
            cases: [1],
            name: "cases throwing thenable want",
            run: (_ctx, n) => ({ value: n }),
            spec: ["evidence.playwright.sync-only"],
            want: ((_n: number) => {
              wantCalls += 1;
              return createThrowingThenable();
            }) as unknown as (n: number) => { readonly value: number },
          });
        }

        const entry = stub.registered[0];
        if (!entry) {
          return {
            errorMessage: "",
            errorName: "",
            kind: item.kind,
            thenAccess,
            unhandledCount: unhandled.length,
            wantCalls,
          };
        }
        const err = await captureAsyncError(() =>
          entry.fn({ page: {} }, { setTimeout: () => {} })
        );
        await new Promise((resolve) => setImmediate(resolve));
        return {
          errorMessage: err.message,
          errorName: err.name,
          kind: item.kind,
          thenAccess,
          unhandledCount: unhandled.length,
          wantCalls,
        };
      } finally {
        process.off("unhandledRejection", onUnhandled);
      }
    }),
  spec: ["evidence.playwright.sync-only"],
  want: (item) => ({
    errorMessage: "want() must be synchronous",
    errorName: "TypeError",
    kind: item.kind,
    thenAccess: 1,
    unhandledCount: 0,
    wantCalls: 1,
  }),
});

scenario({
  boundary: playwrightRuntimeBoundary,
  cases: [
    { kind: "single" as const, nested: false },
    { kind: "single" as const, nested: true },
    { kind: "cases" as const, nested: false },
    { kind: "cases" as const, nested: true },
  ],
  name: "eagerly rejects rejected want() promises in walk() before invoking delayed async run() without unhandled rejections",
  run: async (_world, item) =>
    withTempCwd(setupStubPlaywright, async (dir) => {
      const stub = loadStubModule(dir);
      let wantCalls = 0;
      let runCalls = 0;
      const unhandled: unknown[] = [];
      const onUnhandled = (reason: unknown): void => {
        unhandled.push(reason);
      };
      process.on("unhandledRejection", onUnhandled);
      const makeRejectedWant = (): unknown =>
        item.nested
          ? {
              first: Promise.reject(new Error("walk nested want boom 1")),
              second: Promise.reject(new Error("walk nested want boom 2")),
            }
          : Promise.reject(new Error("walk want boom"));
      try {
        if (item.kind === "single") {
          walkFromEval({
            name: "single rejected want",
            run: async () => {
              runCalls += 1;
              await new Promise((resolve) => setTimeout(resolve, 20));
              return { value: 1 };
            },
            spec: ["evidence.playwright.sync-only"],
            want: (() => {
              wantCalls += 1;
              return makeRejectedWant();
            }) as unknown as () => { readonly value: number },
          });
        } else {
          walkFromEval({
            cases: [1],
            name: "cases rejected want",
            run: async (_ctx, n) => {
              runCalls += 1;
              await new Promise((resolve) => setTimeout(resolve, 20));
              return { value: n };
            },
            spec: ["evidence.playwright.sync-only"],
            want: ((_n: number) => {
              wantCalls += 1;
              return makeRejectedWant();
            }) as unknown as (n: number) => { readonly value: number },
          });
        }

        const entry = stub.registered[0];
        if (!entry) {
          return {
            errorMessage: "",
            errorName: "",
            kind: item.kind,
            nested: item.nested,
            runCalls,
            unhandledCount: unhandled.length,
            wantCalls,
          };
        }
        const err = await captureAsyncError(() =>
          entry.fn({ page: {} }, { setTimeout: () => {} })
        );
        await new Promise((resolve) => setImmediate(resolve));
        return {
          errorMessage: err.message,
          errorName: err.name,
          kind: item.kind,
          nested: item.nested,
          runCalls,
          unhandledCount: unhandled.length,
          wantCalls,
        };
      } finally {
        process.off("unhandledRejection", onUnhandled);
      }
    }),
  spec: ["evidence.playwright.sync-only"],
  want: (item) => ({
    errorMessage: "want() must be synchronous",
    errorName: "TypeError",
    kind: item.kind,
    nested: item.nested,
    runCalls: 0,
    unhandledCount: 0,
    wantCalls: 1,
  }),
});
