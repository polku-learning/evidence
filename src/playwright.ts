import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { assertEvidenceEqual, assertSyncWantValue, prepareCase } from "./compare.js";
import type { SpecId } from "./index.js";
import { validateHeader } from "./types.js";
import type { Evidence, ExactWantBase, Immutable, NoExtraKeys, NonEmptySpec, RejectAnyRun, RejectNever, SyncOnly, ValidSpecArgs, WantBase, WantResult } from "./types.js";

const CURRENT_FILE = fileURLToPath(import.meta.url);
const localRequire = createRequire(import.meta.url);
const playwrightByContext = new Map<string, typeof PlaywrightModule>();

const WINDOWS_DRIVE_PATH_RE = /^[A-Za-z]:[\\/]/;
const WINDOWS_UNC_PATH_RE = /^\\\\[^\\]+[\\/][^\\]+/;
const PLAYWRIGHT_RUNNER_RE = /[\\/]node_modules[\\/](?:@playwright[\\/]test|playwright)[\\/]/;
const PLAYWRIGHT_PACKAGE_ROOT_RE = /^(.*[\\/]node_modules)[\\/](?:@playwright[\\/]test|playwright)[\\/]/;

const isWindowsPath = (value: string): boolean =>
  WINDOWS_DRIVE_PATH_RE.test(value) || WINDOWS_UNC_PATH_RE.test(value);

const getCallerDir = (callerFile: string): string =>
  isWindowsPath(callerFile) ? path.win32.dirname(callerFile) : path.dirname(callerFile);

const getPlaywrightPackageRoot = (fileName: string): string | undefined => {
  const match = PLAYWRIGHT_PACKAGE_ROOT_RE.exec(fileName);
  const nodeModulesDir = match?.[1];
  if (nodeModulesDir === undefined) return undefined;
  const siblingPlaywrightDir = isWindowsPath(nodeModulesDir)
    ? path.win32.join(nodeModulesDir, "playwright")
    : path.join(nodeModulesDir, "playwright");
  try {
    return realpathSync(siblingPlaywrightDir);
  } catch {
    return siblingPlaywrightDir;
  }
};

const detectRunnerFromArgv = (): string | undefined => {
  const entry = process.argv[1];
  if (typeof entry !== "string" || entry.length === 0 || entry.includes("\0")) return undefined;
  const normalized = normalizeCallerFileName(entry) ?? path.resolve(entry);
  if (PLAYWRIGHT_RUNNER_RE.test(normalized)) {
    return normalized;
  }
  try {
    const resolved = realpathSync(normalized);
    if (PLAYWRIGHT_RUNNER_RE.test(resolved)) {
      return resolved;
    }
  } catch {
    // Entry script may be virtual or non-existent on disk.
  }
  return undefined;
};

const detectRunnerFromRequireCache = (): string | undefined => {
  const cache = localRequire.cache;
  if (typeof cache !== "object" || cache === null) return undefined;
  let runnerFile: string | undefined;
  let runnerRoot: string | undefined;
  for (const key of Object.keys(cache)) {
    const fileName = normalizeCallerFileName(key);
    if (fileName === undefined || !PLAYWRIGHT_RUNNER_RE.test(fileName)) continue;
    const packageRoot = getPlaywrightPackageRoot(fileName);
    if (packageRoot === undefined) continue;
    if (runnerRoot === undefined) {
      runnerRoot = packageRoot;
      runnerFile = fileName;
    } else if (packageRoot !== runnerRoot) {
      return undefined;
    }
  }
  return runnerFile;
};

const detectProcessRunnerFile = (): string | undefined =>
  detectRunnerFromArgv() ?? detectRunnerFromRequireCache();

const normalizeCallerFileName = (fileName: string | null | undefined): string | undefined => {
  if (typeof fileName !== "string" || fileName.length === 0) return undefined;
  let candidate = fileName;
  if (candidate.startsWith("file://")) {
    try {
      candidate = fileURLToPath(candidate);
    } catch {
      return undefined;
    }
  }
  if (candidate.length === 0 || candidate.includes("\0")) return undefined;
  if (candidate.startsWith("node:") || candidate.startsWith("/@id/") || candidate.startsWith("/@vite/")) {
    return undefined;
  }
  if (candidate.startsWith("/") || isWindowsPath(candidate)) {
    return candidate;
  }
  return undefined;
};

interface CallerContext {
  readonly callerFile: string | undefined;
  readonly runnerFile: string | undefined;
  readonly runnerCandidates: readonly string[];
}

const captureCallerContext = (
  caller?: Function | undefined,
  fallback: Function = runWalk
): CallerContext => {
  const captureStackTrace = Error.captureStackTrace;
  if (typeof captureStackTrace !== "function") {
    return { callerFile: undefined, runnerFile: detectProcessRunnerFile(), runnerCandidates: [] };
  }

  const currentPrepare = Error.prepareStackTrace;
  const currentLimit = Error.stackTraceLimit;
  Error.prepareStackTrace = (_error, frames) => frames;

  const getFrames = (anchor: Function, limit: number): readonly NodeJS.CallSite[] => {
    Error.stackTraceLimit = limit;
    const tempObj: { stack?: NodeJS.CallSite[] } = {};
    captureStackTrace(tempObj, anchor);
    return Array.isArray(tempObj.stack) ? tempObj.stack : [];
  };

  let explicitCallerFile: string | undefined;
  let firstUserFile: string | undefined;
  let entrySpecFile: string | undefined;
  let runnerFile: string | undefined;

  try {
    if (caller !== undefined) {
      const callerFrames = getFrames(caller, 1);
      if (callerFrames.length > 0) {
        explicitCallerFile = normalizeCallerFileName(callerFrames[0]?.getFileName());
      }
    }
    const fallbackFrames = getFrames(fallback, 30);
    let firstNonCurrentSeen = false;
    for (const frame of fallbackFrames) {
      const fileName = normalizeCallerFileName(frame.getFileName());
      if (fileName === CURRENT_FILE) continue;
      if (!firstNonCurrentSeen) {
        firstNonCurrentSeen = true;
        firstUserFile = fileName;
      }
      if (fileName === undefined) continue;
      if (PLAYWRIGHT_RUNNER_RE.test(fileName)) {
        runnerFile = fileName;
        break;
      }
      entrySpecFile = fileName;
    }
  } finally {
    Error.prepareStackTrace = currentPrepare;
    Error.stackTraceLimit = currentLimit;
  }

  if (runnerFile === undefined) {
    runnerFile = detectProcessRunnerFile();
  }

  const callerFile = explicitCallerFile ?? firstUserFile;
  const runnerCandidates: string[] = [];
  const pushUnique = (file: string | undefined): void => {
    if (file !== undefined && !runnerCandidates.includes(file)) {
      runnerCandidates.push(file);
    }
  };
  if (runnerFile !== undefined) pushUnique(entrySpecFile);
  pushUnique(explicitCallerFile);
  pushUnique(callerFile);
  return { callerFile, runnerFile, runnerCandidates };
};

const isModuleNotFound = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "code" in err && err.code === "MODULE_NOT_FOUND";

const loadPlaywright = (context: CallerContext): typeof PlaywrightModule => {
  const cwd = process.cwd();
  const candidateDirs: string[] = [];
  const candidatesByDir: string[] = [];
  for (const file of context.runnerCandidates) {
    const dir = getCallerDir(file);
    if (!candidateDirs.includes(dir)) {
      candidateDirs.push(dir);
      candidatesByDir.push(file);
    }
  }
  const cacheKey = `${context.runnerFile ?? ""}\0${candidateDirs.join("\0")}\0${cwd}`;
  const cached = playwrightByContext.get(cacheKey);
  if (cached !== undefined) return cached;

  // Keep the consumer peer-resolution contract, but load the observed runner's own public
  // playwright/test entry (the @playwright/test re-export), never an unrelated caller's copy.
  const loadResolved = (fallbackRequire: NodeJS.Require, resolvedPath: string): typeof PlaywrightModule => {
    const resolved = (context.runnerFile !== undefined
      ? createRequire(context.runnerFile)("playwright/test")
      : fallbackRequire(resolvedPath)) as typeof PlaywrightModule;
    playwrightByContext.set(cacheKey, resolved);
    return resolved;
  };

  for (const candidateFile of candidatesByDir) {
    const candidateRequire = createRequire(candidateFile);
    let candidateResolvedPath: string | undefined;
    try {
      candidateResolvedPath = candidateRequire.resolve("@playwright/test");
    } catch (err) {
      if (!isModuleNotFound(err)) throw err;
    }
    if (candidateResolvedPath !== undefined) {
      return loadResolved(candidateRequire, candidateResolvedPath);
    }
  }

  if (!candidateDirs.includes(cwd)) {
    const cwdRequire = createRequire(path.join(cwd, "package.json"));
    let cwdResolvedPath: string | undefined;
    try {
      cwdResolvedPath = cwdRequire.resolve("@playwright/test");
    } catch (err) {
      if (!isModuleNotFound(err)) throw err;
    }
    if (cwdResolvedPath !== undefined) {
      return loadResolved(cwdRequire, cwdResolvedPath);
    }
  }

  let localResolvedPath: string;
  try {
    localResolvedPath = localRequire.resolve("@playwright/test");
  } catch (err) {
    if (isModuleNotFound(err)) {
      const searched =
        context.callerFile !== undefined
          ? `calling spec file (${context.callerFile}), current working directory (${cwd}), or @polku/evidence install path`
          : `current working directory (${cwd}) or @polku/evidence install path`;
      throw new Error(
        `Failed to resolve "@playwright/test" from the ${searched}. Install "@playwright/test" to use walk().`,
        { cause: err }
      );
    }
    throw err;
  }

  return loadResolved(localRequire, localResolvedPath);
};

type RawDomMatchers<T extends Locator | Page> = ReturnType<typeof PlaywrightModule.expect<T>>;

export type DomMatchers<T extends Locator | Page> = {
  [K in keyof RawDomMatchers<T> as RawDomMatchers<T>[K] extends (...args: never[]) => Promise<void>
    ? K
    : never]: RawDomMatchers<T>[K];
} & {
  readonly not: DomMatchers<T>;
};

export type DomExpect = <T extends Locator | Page>(
  target: T,
  messageOrOptions?: string | { readonly message?: string | undefined } | undefined
) => DomMatchers<T>;

type OmittedTestInfoKeys =
  | "duration"
  | "error"
  | "errors"
  | "expectedStatus"
  | "fail"
  | "fixme"
  | "fn"
  | "setTimeout"
  | "skip"
  | "slow"
  | "snapshotSuffix"
  | "status";

export type WalkTestInfo = Readonly<Omit<TestInfo, OmittedTestInfoKeys>>;

const WALK_TEST_INFO_PROPS = [
  "annotations",
  "attachments",
  "column",
  "config",
  "file",
  "line",
  "outputDir",
  "parallelIndex",
  "project",
  "repeatEachIndex",
  "retry",
  "snapshotDir",
  "tags",
  "testId",
  "timeout",
  "title",
  "titlePath",
  "workerIndex",
] as const;

const createWalkTestInfo = (testInfo: TestInfo): WalkTestInfo => {
  const view: Record<string, unknown> = {
    attach: (...args: unknown[]) => Reflect.apply(testInfo.attach, testInfo, args),
    outputPath: (...args: unknown[]) => Reflect.apply(testInfo.outputPath, testInfo, args),
    snapshotPath: (...args: unknown[]) => Reflect.apply(testInfo.snapshotPath, testInfo, args),
  };
  for (const prop of WALK_TEST_INFO_PROPS) {
    Object.defineProperty(view, prop, {
      configurable: false,
      enumerable: true,
      get: () => testInfo[prop],
    });
  }
  return Object.freeze(view) as unknown as WalkTestInfo;
};

export interface WalkContext {
  readonly dom: DomExpect;
  readonly page: Page;
  readonly testInfo: WalkTestInfo;
}

type WalkBaseOptions<Spec extends string = SpecId> = {
  readonly caller?: Function | undefined;
  readonly name: string;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
};

export type WalkOptions<R, E extends WantBase<R>, X = void, Spec extends string = SpecId> = (
  | {
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly want: (x: X) => WantResult<R, E>;
    }
  | {
      readonly cases?: never;
      readonly run: (ctx: WalkContext) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly want: () => WantResult<R, E>;
    }
) & WalkBaseOptions<Spec> & RejectNever<R, E> & RejectAnyRun<R>;

export type AsyncUnionWalkOptions<R, E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void, Spec extends string = SpecId> = (
  | {
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (ctx: WalkContext, x: X) => R & Evidence<Awaited<R>>;
      readonly want: (x: X) => WantResult<Awaited<R>, E>;
    }
  | {
      readonly cases?: never;
      readonly run: (ctx: WalkContext) => R & Evidence<Awaited<R>>;
      readonly want: () => WantResult<Awaited<R>, E>;
    }
) & WalkBaseOptions<Spec> & RejectNever<Awaited<R>, E>;

export interface PlaywrightDialect<Spec extends string = SpecId> {
  walk<const R, const E extends WantBase<R>, X = void>(options: WalkOptions<R, E, X, Spec>): void;
  walk<const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(options: AsyncUnionWalkOptions<R, E, X, Spec>): void;
}

function registerPlaywrightTest(
  pw: typeof PlaywrightModule,
  title: string,
  fn: (args: { readonly page: Page }, testInfo: TestInfo) => Promise<void>,
  timeout?: number | undefined,
  caller?: Function | undefined,
  fallback: Function = registerPlaywrightTest
): void {
  const register = (): void => {
    if (timeout !== undefined) {
      pw.test.describe(() => {
        pw.test.setTimeout(timeout);
        pw.test(title, fn);
      });
      return;
    }
    pw.test(title, fn);
  };

  const original = Error.captureStackTrace;
  if (typeof original !== "function") {
    register();
    return;
  }

  Error.captureStackTrace = (target, opt) => {
    if (opt !== undefined) {
      original(target, opt);
      return;
    }
    if (caller !== undefined) {
      const currentPrepare = Error.prepareStackTrace;
      const currentLimit = Error.stackTraceLimit;
      let callerFrame: NodeJS.CallSite | undefined;
      Error.prepareStackTrace = (_error, frames) => frames;
      Error.stackTraceLimit = 1;
      try {
        const tempObj: { stack?: NodeJS.CallSite[] } = {};
        original(tempObj, caller);
        const frames = tempObj.stack;
        if (Array.isArray(frames) && frames.length > 0) {
          callerFrame = frames[0];
        }
      } finally {
        Error.prepareStackTrace = currentPrepare;
        Error.stackTraceLimit = currentLimit;
      }
      if (callerFrame !== undefined && typeof currentPrepare === "function") {
        (target as { stack?: unknown }).stack = currentPrepare(target as Error, [callerFrame, callerFrame]);
        return;
      }
    }
    original(target, fallback);
  };

  try {
    register();
  } finally {
    Error.captureStackTrace = original;
  }
}

function runWalk<Spec extends string, R, E extends WantBase<Awaited<R>> & ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
  options: WalkOptions<Awaited<R>, E, X, Spec> | AsyncUnionWalkOptions<R, E, X, Spec>,
  defaultCaller?: Function | undefined
): void {
  const title = validateHeader(options.spec, options.name, "walk");
  if ("cases" in options && options.cases !== undefined && options.cases.length === 0) {
    throw new RangeError("walk() cases requires at least 1 item");
  }
  const callerContext = captureCallerContext(options.caller ?? defaultCaller, runWalk);
  const pw = loadPlaywright(callerContext);
  const dom: DomExpect = (target, messageOrOptions) => {
    if (messageOrOptions === undefined) return pw.expect(target);
    if (typeof messageOrOptions === "string") return pw.expect(target, messageOrOptions);
    if (messageOrOptions.message === undefined) return pw.expect(target);
    return pw.expect(target, { message: messageOrOptions.message });
  };
  if ("cases" in options && options.cases !== undefined) {
    const run = options.run;
    const want = options.want;
    let index = 0;
    for (const input of options.cases) {
      index += 1;
      registerPlaywrightTest(
        pw,
        `${title} [case ${index}]`,
        async ({ page }: { readonly page: Page }, testInfo: TestInfo): Promise<void> => {
          const ctx: WalkContext = { dom, page, testInfo: createWalkTestInfo(testInfo) };
          const { sample, check } = prepareCase(input, want, "cases");
          check(await run(ctx, sample));
        },
        options.timeout,
        options.caller ?? defaultCaller,
        runWalk
      );
    }
    return;
  }
  registerPlaywrightTest(
    pw,
    title,
    async ({ page }: { readonly page: Page }, testInfo: TestInfo): Promise<void> => {
      const ctx: WalkContext = { dom, page, testInfo: createWalkTestInfo(testInfo) };
      const expected = assertSyncWantValue(options.want());
      assertEvidenceEqual(await options.run(ctx), expected);
    },
    options.timeout,
    options.caller ?? defaultCaller,
    runWalk
  );
}

export function createPlaywrightDialect<Spec extends string = SpecId>(
  ..._guard: ValidSpecArgs<Spec>
): PlaywrightDialect<Spec> {
  function dialectWalk<const R, const E extends WantBase<R>, X = void>(
    options: WalkOptions<R, E, X, Spec>
  ): void;
  function dialectWalk<const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
    options: AsyncUnionWalkOptions<R, E, X, Spec>
  ): void;
  function dialectWalk<R, E extends WantBase<Awaited<R>> & ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
    options: WalkOptions<Awaited<R>, E, X, Spec> | AsyncUnionWalkOptions<R, E, X, Spec>
  ): void {
    runWalk<Spec, R, E, X>(options, dialectWalk);
  }
  return {
    walk: dialectWalk,
  };
}

export function walk<const R, const E extends WantBase<R>, X = void>(
  options: WalkOptions<R, E, X, SpecId>
): void;
export function walk<const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
  options: AsyncUnionWalkOptions<R, E, X, SpecId>
): void;
export function walk<R, E extends WantBase<Awaited<R>> & ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
  options: WalkOptions<Awaited<R>, E, X, SpecId> | AsyncUnionWalkOptions<R, E, X, SpecId>
): void {
  runWalk<SpecId, R, E, X>(options);
}

export type { Evidence, Immutable, NoExtraKeys, NonEmptySpec, SyncOnly, WantBase };
