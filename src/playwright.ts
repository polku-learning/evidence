import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { prepareCase } from "./compare.js";
import type { SpecId } from "./index.js";
import { validateHeader } from "./types.js";
import type { Evidence, Immutable, NonEmptySpec, SyncOnly } from "./types.js";

const localRequire = createRequire(import.meta.url);

const loadPlaywright = (): typeof PlaywrightModule => {
  const cwdManifest = path.join(process.cwd(), "package.json");
  if (existsSync(cwdManifest)) {
    try {
      return createRequire(cwdManifest)("@playwright/test") as typeof PlaywrightModule;
    } catch {
      return localRequire("@playwright/test") as typeof PlaywrightModule;
    }
  }
  return localRequire("@playwright/test") as typeof PlaywrightModule;
};

export type DomExpect = <T extends Locator | Page>(
  target: T,
  messageOrOptions?: string | { readonly message?: string | undefined } | undefined
) => ReturnType<typeof PlaywrightModule.expect<T>>;

export interface WalkContext {
  readonly dom: DomExpect;
  readonly page: Page;
  readonly testInfo: TestInfo;
}

export type WalkOptions<R, E extends Immutable<R>, X = void, Spec extends string = SpecId> = (
  | { readonly cases: readonly [X, ...X[]] }
  | { readonly cases?: never }
) & {
  readonly caller?: Function | undefined;
  readonly name: string;
  readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
  readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
};

export interface PlaywrightDialect<Spec extends string = SpecId> {
  walk<const R, const E extends Immutable<R>, X = void>(
    options: WalkOptions<R, E, X, Spec>
  ): void;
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

function runWalk<Spec extends string, const R, const E extends Immutable<R>, X = void>(
  options: WalkOptions<R, E, X, Spec>,
  defaultCaller?: Function | undefined
): void {
  const title = validateHeader(options.spec, options.name, "walk");
  const pw = loadPlaywright();
  const dom: DomExpect = (target, messageOrOptions) => {
    if (messageOrOptions === undefined) return pw.expect(target);
    if (typeof messageOrOptions === "string") return pw.expect(target, messageOrOptions);
    if (messageOrOptions.message === undefined) return pw.expect(target);
    return pw.expect(target, { message: messageOrOptions.message });
  };
  registerPlaywrightTest(
    pw,
    title,
    async ({ page }, testInfo) => {
      const ctx: WalkContext = { dom, page, testInfo };
      const run = async (input: X): Promise<void> => {
        const { sample, check } = prepareCase(input, options.want);
        check(await options.run(ctx, sample));
      };
      if ("cases" in options && options.cases !== undefined) {
        if (options.cases.length === 0) throw new RangeError("walk() cases requires at least 1 item");
        for (const input of options.cases) await run(input);
        return;
      }
      await run(undefined as X);
    },
    options.timeout,
    options.caller ?? defaultCaller,
    runWalk
  );
}

export function createPlaywrightDialect<Spec extends string = SpecId>(): PlaywrightDialect<Spec> {
  const dialectWalk: PlaywrightDialect<Spec>["walk"] = (options) => {
    runWalk(options, dialectWalk);
  };
  return { walk: dialectWalk };
}

export function walk<const R, const E extends Immutable<R>, X = void>(
  options: WalkOptions<R, E, X, SpecId>
): void {
  runWalk(options);
}

export type { Evidence, Immutable, SyncOnly };
