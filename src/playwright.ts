import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import type * as PlaywrightModule from "@playwright/test";
import type {
  Locator,
  Page,
  PageAssertionsToHaveScreenshotOptions,
  TestInfo,
} from "@playwright/test";
import { prepareCase } from "./compare.ts";
import type { SpecId } from "./index.ts";
import { validateHeader } from "./types.ts";
import type { Evidence, Immutable, NonEmptySpec, SyncOnly } from "./types.ts";

const PLAYWRIGHT_PEER_RANGE = ">=1.50.0 <2";
const localRequire = createRequire(import.meta.url);
let cachedPlaywright: typeof PlaywrightModule | undefined;

const loadPlaywright = (): typeof PlaywrightModule => {
  if (cachedPlaywright !== undefined) return cachedPlaywright;
  const cwdManifest = path.join(process.cwd(), "package.json");
  let resolved: typeof PlaywrightModule | undefined;
  let cause: unknown;
  if (existsSync(cwdManifest)) {
    try {
      resolved = createRequire(cwdManifest)("@playwright/test") as typeof PlaywrightModule;
    } catch {
      // Fall through to package-local resolution.
    }
  }
  if (resolved === undefined) {
    try {
      resolved = localRequire("@playwright/test") as typeof PlaywrightModule;
    } catch (err) {
      cause = err;
    }
  }
  if (resolved === undefined) {
    throw new Error(
      `walk() requires optional peer dependency "@playwright/test" (${PLAYWRIGHT_PEER_RANGE}). Install it with your package manager (e.g., npm install -D @playwright/test).`,
      { cause }
    );
  }
  cachedPlaywright = resolved;
  return resolved;
};

type AriaRole =
  | "alert"
  | "alertdialog"
  | "application"
  | "article"
  | "banner"
  | "blockquote"
  | "button"
  | "caption"
  | "cell"
  | "checkbox"
  | "code"
  | "columnheader"
  | "combobox"
  | "complementary"
  | "contentinfo"
  | "definition"
  | "deletion"
  | "dialog"
  | "directory"
  | "document"
  | "emphasis"
  | "feed"
  | "figure"
  | "form"
  | "generic"
  | "grid"
  | "gridcell"
  | "group"
  | "heading"
  | "img"
  | "insertion"
  | "link"
  | "list"
  | "listbox"
  | "listitem"
  | "log"
  | "main"
  | "marquee"
  | "math"
  | "meter"
  | "menu"
  | "menubar"
  | "menuitem"
  | "menuitemcheckbox"
  | "menuitemradio"
  | "navigation"
  | "none"
  | "note"
  | "option"
  | "paragraph"
  | "presentation"
  | "progressbar"
  | "radio"
  | "radiogroup"
  | "region"
  | "row"
  | "rowgroup"
  | "rowheader"
  | "scrollbar"
  | "search"
  | "searchbox"
  | "separator"
  | "slider"
  | "spinbutton"
  | "status"
  | "strong"
  | "subscript"
  | "superscript"
  | "switch"
  | "tab"
  | "table"
  | "tablist"
  | "tabpanel"
  | "term"
  | "textbox"
  | "time"
  | "timer"
  | "toolbar"
  | "tooltip"
  | "tree"
  | "treegrid"
  | "treeitem";

interface LocatorScreenshotOptions {
  animations?: "disabled" | "allow";
  caret?: "hide" | "initial";
  mask?: Array<Locator>;
  maskColor?: string;
  maxDiffPixelRatio?: number;
  maxDiffPixels?: number;
  omitBackground?: boolean;
  scale?: "css" | "device";
  signal?: AbortSignal;
  stylePath?: string | Array<string>;
  threshold?: number;
  timeout?: number;
}

export interface DomLocatorAssertions {
  readonly not: DomLocatorAssertions;
  toBeAttached(options?: {
    attached?: boolean;
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeChecked(options?: {
    checked?: boolean;
    indeterminate?: boolean;
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeDisabled(options?: {
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeEditable(options?: {
    editable?: boolean;
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeEmpty(options?: {
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeEnabled(options?: {
    enabled?: boolean;
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeFocused(options?: {
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeHidden(options?: {
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeInViewport(options?: {
    ratio?: number;
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
  toBeVisible(options?: {
    signal?: AbortSignal;
    timeout?: number;
    visible?: boolean;
  }): Promise<void>;
  toContainClass(
    expected: string | ReadonlyArray<string>,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toContainText(
    expected: string | RegExp | ReadonlyArray<string | RegExp>,
    options?: {
      ignoreCase?: boolean;
      signal?: AbortSignal;
      timeout?: number;
      useInnerText?: boolean;
    }
  ): Promise<void>;
  toHaveAccessibleDescription(
    description: string | RegExp,
    options?: {
      ignoreCase?: boolean;
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveAccessibleErrorMessage(
    errorMessage: string | RegExp,
    options?: {
      ignoreCase?: boolean;
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveAccessibleName(
    name: string | RegExp,
    options?: {
      ignoreCase?: boolean;
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveAttribute(
    name: string,
    value: string | RegExp,
    options?: {
      ignoreCase?: boolean;
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveAttribute(
    name: string,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveClass(
    expected: string | RegExp | ReadonlyArray<string | RegExp>,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveCount(
    count: number,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveCSS(
    name: string,
    value: string | RegExp,
    options?: {
      pseudo?: "before" | "after";
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveId(
    id: string | RegExp,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveJSProperty(
    name: string,
    value: unknown,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveRole(
    role: AriaRole,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveScreenshot(
    name: string | ReadonlyArray<string>,
    options?: LocatorScreenshotOptions
  ): Promise<void>;
  toHaveScreenshot(options?: LocatorScreenshotOptions): Promise<void>;
  toHaveText(
    expected: string | RegExp | ReadonlyArray<string | RegExp>,
    options?: {
      ignoreCase?: boolean;
      signal?: AbortSignal;
      timeout?: number;
      useInnerText?: boolean;
    }
  ): Promise<void>;
  toHaveValue(
    value: string | RegExp,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveValues(
    values: ReadonlyArray<string | RegExp>,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toMatchAriaSnapshot(
    expected: string,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toMatchAriaSnapshot(options?: {
    name?: string;
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
}

export interface DomPageAssertions {
  readonly not: DomPageAssertions;
  toHaveScreenshot(
    name: string | ReadonlyArray<string>,
    options?: PageAssertionsToHaveScreenshotOptions
  ): Promise<void>;
  toHaveScreenshot(options?: PageAssertionsToHaveScreenshotOptions): Promise<void>;
  toHaveTitle(
    titleOrRegExp: string | RegExp,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toHaveURL(
    url: string | RegExp | URLPattern | ((url: URL) => boolean),
    options?: {
      ignoreCase?: boolean;
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toMatchAriaSnapshot(
    expected: string,
    options?: {
      signal?: AbortSignal;
      timeout?: number;
    }
  ): Promise<void>;
  toMatchAriaSnapshot(options?: {
    name?: string;
    signal?: AbortSignal;
    timeout?: number;
  }): Promise<void>;
}

export interface DomExpect {
  (
    target: Locator,
    messageOrOptions?: string | { readonly message?: string }
  ): DomLocatorAssertions;
  (
    target: Page,
    messageOrOptions?: string | { readonly message?: string }
  ): DomPageAssertions;
}

export interface WalkContext {
  readonly dom: DomExpect;
  readonly page: Page;
  readonly testInfo: TestInfo;
}

export type WalkOptions<
  R,
  E extends Immutable<R>,
  X = void,
  Spec extends string = SpecId,
> = (
  | { readonly cases: readonly [X, ...X[]] }
  | { readonly cases?: never }
) & {
  readonly name: string;
  readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
  readonly spec: NonEmptySpec<Spec>;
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
    original(target, opt ?? runWalk);
  };
  try {
    pw.test(title, fn);
  } finally {
    Error.captureStackTrace = original;
  }
}

const runWalk = <Spec extends string, const R, const E extends Immutable<R>, X = void>(
  options: WalkOptions<R, E, X, Spec>
): void => {
  const title = validateHeader(options.spec, options.name, "walk");
  const pw = loadPlaywright();
  function dom(
    target: Locator,
    messageOrOptions?: string | { readonly message?: string }
  ): DomLocatorAssertions;
  function dom(
    target: Page,
    messageOrOptions?: string | { readonly message?: string }
  ): DomPageAssertions;
  function dom(
    target: Locator | Page,
    messageOrOptions?: string | { readonly message?: string }
  ): DomLocatorAssertions | DomPageAssertions {
    return pw.expect(target, messageOrOptions) as DomLocatorAssertions | DomPageAssertions;
  }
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
};

export interface PlaywrightDialect<Spec extends string = SpecId> {
  walk<const R, const E extends Immutable<R>, X = void>(
    options: WalkOptions<R, E, X, Spec>
  ): void;
}

export function createPlaywrightDialect<Spec extends string = SpecId>(): PlaywrightDialect<Spec> {
  return {
    walk: (options) => {
      runWalk(options);
    },
  };
}

export function walk<const R, const E extends Immutable<R>, X = void>(
  options: WalkOptions<R, E, X, SpecId>
): void {
  runWalk(options);
}
