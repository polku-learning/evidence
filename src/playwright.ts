import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as PlaywrightModule from "@playwright/test";
import type { Locator, Page, TestInfo } from "@playwright/test";
import { assertEvidenceEqual } from "./compare.ts";
import type { SpecId } from "./index.ts";
import { validateHeader } from "./types.ts";
import type { Evidence, Immutable, SyncOnly } from "./types.ts";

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
  messageOrOptions?: string | { readonly message?: string }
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
  readonly timeout?: number;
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
  const pw = loadPlaywright();
  const dom: DomExpect = (target, messageOrOptions) => pw.expect(target, messageOrOptions);
  registerPlaywrightTest(pw, title, async ({ page }, testInfo) => {
    if (options.timeout !== undefined) testInfo.setTimeout(options.timeout);
    const ctx: WalkContext = { dom, page, testInfo };
    if ("cases" in options && options.cases !== undefined) {
      if (options.cases.length === 0) throw new RangeError("walk() cases requires at least 1 item");
      for (const input of options.cases) assertEvidenceEqual(await options.run(ctx, input), options.want(input), input);
      return;
    }
    assertEvidenceEqual(await options.run(ctx, undefined as X), options.want(undefined as X));
  });
}
