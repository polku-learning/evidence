import type { Locator, Page, PageAssertionsToHaveScreenshotOptions, TestInfo } from "@playwright/test";
import type { SpecId } from "./index.ts";
import type { Evidence, Immutable, NonEmptySpec, SyncOnly } from "./types.ts";
type AriaRole = "alert" | "alertdialog" | "application" | "article" | "banner" | "blockquote" | "button" | "caption" | "cell" | "checkbox" | "code" | "columnheader" | "combobox" | "complementary" | "contentinfo" | "definition" | "deletion" | "dialog" | "directory" | "document" | "emphasis" | "feed" | "figure" | "form" | "generic" | "grid" | "gridcell" | "group" | "heading" | "img" | "insertion" | "link" | "list" | "listbox" | "listitem" | "log" | "main" | "marquee" | "math" | "meter" | "menu" | "menubar" | "menuitem" | "menuitemcheckbox" | "menuitemradio" | "navigation" | "none" | "note" | "option" | "paragraph" | "presentation" | "progressbar" | "radio" | "radiogroup" | "region" | "row" | "rowgroup" | "rowheader" | "scrollbar" | "search" | "searchbox" | "separator" | "slider" | "spinbutton" | "status" | "strong" | "subscript" | "superscript" | "switch" | "tab" | "table" | "tablist" | "tabpanel" | "term" | "textbox" | "time" | "timer" | "toolbar" | "tooltip" | "tree" | "treegrid" | "treeitem";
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
    toContainClass(expected: string | ReadonlyArray<string>, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toContainText(expected: string | RegExp | ReadonlyArray<string | RegExp>, options?: {
        ignoreCase?: boolean;
        signal?: AbortSignal;
        timeout?: number;
        useInnerText?: boolean;
    }): Promise<void>;
    toHaveAccessibleDescription(description: string | RegExp, options?: {
        ignoreCase?: boolean;
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveAccessibleErrorMessage(errorMessage: string | RegExp, options?: {
        ignoreCase?: boolean;
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveAccessibleName(name: string | RegExp, options?: {
        ignoreCase?: boolean;
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveAttribute(name: string, value: string | RegExp, options?: {
        ignoreCase?: boolean;
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveAttribute(name: string, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveClass(expected: string | RegExp | ReadonlyArray<string | RegExp>, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveCount(count: number, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveCSS(name: string, value: string | RegExp, options?: {
        pseudo?: "before" | "after";
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveId(id: string | RegExp, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveJSProperty(name: string, value: unknown, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveRole(role: AriaRole, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveScreenshot(name: string | ReadonlyArray<string>, options?: LocatorScreenshotOptions): Promise<void>;
    toHaveScreenshot(options?: LocatorScreenshotOptions): Promise<void>;
    toHaveText(expected: string | RegExp | ReadonlyArray<string | RegExp>, options?: {
        ignoreCase?: boolean;
        signal?: AbortSignal;
        timeout?: number;
        useInnerText?: boolean;
    }): Promise<void>;
    toHaveValue(value: string | RegExp, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveValues(values: ReadonlyArray<string | RegExp>, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toMatchAriaSnapshot(expected: string, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toMatchAriaSnapshot(options?: {
        name?: string;
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
}
export interface DomPageAssertions {
    readonly not: DomPageAssertions;
    toHaveScreenshot(name: string | ReadonlyArray<string>, options?: PageAssertionsToHaveScreenshotOptions): Promise<void>;
    toHaveScreenshot(options?: PageAssertionsToHaveScreenshotOptions): Promise<void>;
    toHaveTitle(titleOrRegExp: string | RegExp, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toHaveURL(url: string | RegExp | URLPattern | ((url: URL) => boolean), options?: {
        ignoreCase?: boolean;
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toMatchAriaSnapshot(expected: string, options?: {
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
    toMatchAriaSnapshot(options?: {
        name?: string;
        signal?: AbortSignal;
        timeout?: number;
    }): Promise<void>;
}
export interface DomExpect {
    (target: Locator, messageOrOptions?: string | {
        readonly message?: string;
    }): DomLocatorAssertions;
    (target: Page, messageOrOptions?: string | {
        readonly message?: string;
    }): DomPageAssertions;
}
export interface WalkContext {
    readonly dom: DomExpect;
    readonly page: Page;
    readonly testInfo: TestInfo;
}
export type WalkOptions<R, E extends Immutable<R>, X = void, Spec extends string = SpecId> = ({
    readonly cases: readonly [X, ...X[]];
} | {
    readonly cases?: never;
}) & {
    readonly name: string;
    readonly run: (ctx: WalkContext, x: X) => (R & Evidence<R>) | Promise<R & Evidence<R>>;
    readonly spec: NonEmptySpec<Spec>;
    readonly timeout?: number;
    readonly want: (x: X) => E & Evidence<E> & SyncOnly<E>;
};
export interface PlaywrightDialect<Spec extends string = SpecId> {
    walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X, Spec>): void;
}
export declare function createPlaywrightDialect<Spec extends string = SpecId>(): PlaywrightDialect<Spec>;
export declare function walk<const R, const E extends Immutable<R>, X = void>(options: WalkOptions<R, E, X, SpecId>): void;
export {};
