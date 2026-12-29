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

export type WalkOptions<R, E extends Immutable<R>, X = void> = (
  | { readonly cases: readonly [X, ...X[]] }
  | { readonly cases?: never }
) & {
  readonly name: string;
  readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
  readonly spec: readonly [SpecId, ...SpecId[]];
  readonly timeout?: number | undefined;
  readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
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
): void {
  const title = validateHeader(options.spec, options.name, "walk");
  const cases = "cases" in options && options.cases !== undefined ? options.cases : undefined;
  if (cases !== undefined && cases.length === 0) {
    throw new RangeError("walk() cases requires at least 1 item");
  }
  const pw = loadPlaywright();
  const dom: DomExpect = (target, messageOrOptions) => {
    if (messageOrOptions === undefined) return pw.expect(target);
    if (typeof messageOrOptions === "string") return pw.expect(target, messageOrOptions);
    if (messageOrOptions.message === undefined) return pw.expect(target);
    return pw.expect(target, { message: messageOrOptions.message });
  };
  const createRunner = (input: X) => async ({ page }: { readonly page: Page }, testInfo: TestInfo): Promise<void> => {
    if (options.timeout !== undefined) testInfo.setTimeout(options.timeout);
    const ctx: WalkContext = { dom, page, testInfo };
    const { sample, check } = prepareCase(input, options.want);
    check(await options.run(ctx, sample));
  };
  if (cases !== undefined) {
    for (const [index, input] of cases.entries()) {
      registerPlaywrightTest(pw, `${title} [case ${index + 1}]`, createRunner(input));
    }
    return;
  }
  registerPlaywrightTest(pw, title, createRunner(undefined as X));
}

export type { Evidence, Immutable, SyncOnly };
