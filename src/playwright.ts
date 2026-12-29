import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { prepareCase } from "./compare.js";
import type { SpecId } from "./index.js";
import { validateHeader } from "./types.js";
import type { Evidence, Immutable, SyncOnly } from "./types.js";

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

type WalkOptionsBase<E, X> = (
  | { readonly cases: readonly [X, ...X[]] }
  | { readonly cases?: never }
) & {
  readonly name: string;
  readonly spec: readonly [SpecId, ...SpecId[]];
  readonly timeout?: number | undefined;
  readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
};

export type WalkOptions<R, E extends Immutable<R>, X = void> =
  WalkOptionsBase<E, X> & {
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | PromiseLike<R & Evidence<R>>;
  };

export type AsyncUnionWalkOptions<R, E extends Immutable<Awaited<R>>, X = void> =
  WalkOptionsBase<E, X> & {
    readonly run: (ctx: WalkContext, x: X) => R & Evidence<Awaited<R>>;
  };

function registerPlaywrightTest(
  pw: typeof PlaywrightModule,
  title: string,
  fn: (args: { readonly page: Page }, testInfo: TestInfo) => Promise<void>
): void {
  const original = Error.captureStackTrace;
  if (typeof original !== "function") {
    pw.test(title, fn);
    return;
  }
  Error.captureStackTrace = (target, opt) => {
    original(target, opt ?? registerPlaywrightTest);
  };
  try {
    pw.test(title, fn);
  } finally {
    Error.captureStackTrace = original;
  }
}

export function walk<const R, const E extends Immutable<R>, X = void>(
  options: WalkOptions<R, E, X>
): void;
export function walk<const R, const E extends Immutable<Awaited<R>>, X = void>(
  options: AsyncUnionWalkOptions<R, E, X>
): void;
export function walk<R, E extends Immutable<Awaited<R>>, X = void>(
  options: WalkOptions<Awaited<R>, E, X> | AsyncUnionWalkOptions<R, E, X>
): void {
  const title = validateHeader(options.spec, options.name, "walk");
  const pw = loadPlaywright();
  const dom: DomExpect = (target, messageOrOptions) => {
    if (messageOrOptions === undefined) return pw.expect(target);
    if (typeof messageOrOptions === "string") return pw.expect(target, messageOrOptions);
    if (messageOrOptions.message === undefined) return pw.expect(target);
    return pw.expect(target, { message: messageOrOptions.message });
  };
  registerPlaywrightTest(pw, title, async ({ page }, testInfo) => {
    if (options.timeout !== undefined) testInfo.setTimeout(options.timeout);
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
  });
}

export type { Evidence, Immutable, SyncOnly };
