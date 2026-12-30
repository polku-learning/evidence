import { createRequire } from "node:module";
import path from "node:path";
import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { assertEvidenceEqual, prepareCase } from "./compare.js";
import type { SpecId } from "./index.js";
import { validateHeader } from "./types.js";
import type { Evidence, Immutable, NoExtraKeys, NonEmptySpec, RejectNever, SyncOnly, ValidSpecArgs, WantBase } from "./types.js";

const localRequire = createRequire(import.meta.url);
const playwrightByCwd = new Map<string, typeof PlaywrightModule>();

const isModuleNotFound = (err: unknown): boolean =>
  typeof err === "object" && err !== null && "code" in err && err.code === "MODULE_NOT_FOUND";

const loadPlaywright = (): typeof PlaywrightModule => {
  const cwd = process.cwd();
  const cached = playwrightByCwd.get(cwd);
  if (cached !== undefined) return cached;

  const cwdRequire = createRequire(path.join(cwd, "package.json"));
  let resolvedPath: string | undefined;
  try {
    resolvedPath = cwdRequire.resolve("@playwright/test");
  } catch (err) {
    if (!isModuleNotFound(err)) throw err;
  }
  let resolved: typeof PlaywrightModule;
  if (resolvedPath !== undefined) {
    resolved = cwdRequire(resolvedPath) as typeof PlaywrightModule;
  } else {
    let localResolved: string;
    try {
      localResolved = localRequire.resolve("@playwright/test");
    } catch (err) {
      if (isModuleNotFound(err)) {
        throw new Error(
          'Failed to resolve "@playwright/test" from the current working directory or @polku/evidence install path. Install "@playwright/test" to use walk().',
          { cause: err }
        );
      }
      throw err;
    }
    resolved = localRequire(localResolved) as typeof PlaywrightModule;
  }

  playwrightByCwd.set(cwd, resolved);
  return resolved;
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

export interface WalkContext {
  readonly dom: DomExpect;
  readonly page: Page;
  readonly testInfo: TestInfo;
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
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoExtraKeys<NoInfer<R>, E>;
    }
  | {
      readonly cases?: never;
      readonly run: (ctx: WalkContext) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
      readonly want: () => E & Evidence<E> & SyncOnly<E> & NoExtraKeys<NoInfer<R>, E>;
    }
) & WalkBaseOptions<Spec> & RejectNever<R, E>;

type NoInferAwaited<R> = [Awaited<R>][Awaited<R> extends unknown ? 0 : never];

export type AsyncUnionWalkOptions<R, E extends Immutable<Awaited<R>>, X = void, Spec extends string = SpecId> = (
  | {
      readonly cases: readonly [unknown, ...unknown[]] & readonly X[];
      readonly run: (ctx: WalkContext, x: X) => R & Evidence<Awaited<R>>;
      readonly want: (x: X) => E & Evidence<E> & SyncOnly<E> & NoExtraKeys<NoInferAwaited<R>, E>;
    }
  | {
      readonly cases?: never;
      readonly run: (ctx: WalkContext) => R & Evidence<Awaited<R>>;
      readonly want: () => E & Evidence<E> & SyncOnly<E> & NoExtraKeys<NoInferAwaited<R>, E>;
    }
) & WalkBaseOptions<Spec> & RejectNever<Awaited<R>, E>;

export interface PlaywrightDialect<Spec extends string = SpecId> {
  walk<const R, const E extends WantBase<R>, X = void>(options: WalkOptions<R, E, X, Spec>): void;
  walk<const R, const E extends Immutable<Awaited<R>>, X = void>(options: AsyncUnionWalkOptions<R, E, X, Spec>): void;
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

function runWalk<Spec extends string, R, E extends WantBase<Awaited<R>> & Immutable<Awaited<R>>, X = void>(
  options: WalkOptions<Awaited<R>, E, X, Spec> | AsyncUnionWalkOptions<R, E, X, Spec>,
  defaultCaller?: Function | undefined
): void {
  const title = validateHeader(options.spec, options.name, "walk");
  if ("cases" in options && options.cases !== undefined && options.cases.length === 0) {
    throw new RangeError("walk() cases requires at least 1 item");
  }
  const pw = loadPlaywright();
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
          const ctx: WalkContext = { dom, page, testInfo };
          const { sample, check } = prepareCase(input, want);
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
      const ctx: WalkContext = { dom, page, testInfo };
      assertEvidenceEqual(await options.run(ctx), options.want());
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
  function dialectWalk<const R, const E extends Immutable<Awaited<R>>, X = void>(
    options: AsyncUnionWalkOptions<R, E, X, Spec>
  ): void;
  function dialectWalk<R, E extends WantBase<Awaited<R>> & Immutable<Awaited<R>>, X = void>(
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
export function walk<const R, const E extends Immutable<Awaited<R>>, X = void>(
  options: AsyncUnionWalkOptions<R, E, X, SpecId>
): void;
export function walk<R, E extends WantBase<Awaited<R>> & Immutable<Awaited<R>>, X = void>(
  options: WalkOptions<Awaited<R>, E, X, SpecId> | AsyncUnionWalkOptions<R, E, X, SpecId>
): void {
  runWalk<SpecId, R, E, X>(options);
}

export type { Evidence, Immutable, NoExtraKeys, NonEmptySpec, SyncOnly, WantBase };
