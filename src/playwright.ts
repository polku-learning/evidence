import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { prepareCase } from "./compare.js";
import type { SpecId } from "./index.js";
import { validateHeader } from "./types.js";
import type { Evidence, Immutable, NonEmptySpec, SyncOnly, ValidSpecArgs } from "./types.js";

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
  readonly name: string;
  readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
  readonly spec: NonEmptySpec<Spec>;
  readonly timeout?: number | undefined;
  readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
};

export interface PlaywrightDialect<Spec extends string = SpecId> {
  walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X, Spec>): void;
}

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
    original(target, opt ?? runWalk);
  };
  try {
    pw.test(title, fn);
  } finally {
    Error.captureStackTrace = original;
  }
}

function runWalk<Spec extends string, const R, const E extends Immutable<R>, X = void>(
  options: WalkOptions<R, E, X, Spec>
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

export function createPlaywrightDialect<Spec extends string = SpecId>(
  ..._guard: ValidSpecArgs<Spec>
): PlaywrightDialect<Spec> {
  return {
    walk: (options) => { runWalk(options); },
  };
}

export function walk<const R, const E extends Immutable<R>, X = void>(
  options: WalkOptions<R, E, X, SpecId>
): void {
  runWalk(options);
}

export type { Evidence, Immutable, SyncOnly };
