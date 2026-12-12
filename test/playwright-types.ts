import type { expect, Locator, Page } from "@playwright/test";
import {
  createPlaywrightDialect,
  walk,
} from "../src/playwright.ts";
import type {
  DomExpect,
  DomLocatorAssertions,
  DomPageAssertions,
} from "../src/playwright.ts";

// Verify upstream @playwright/test matchers remain assignable to owned DOM interfaces.
type AssertTrue<T extends true> = T;
type _LocatorAssertionsAssignable = AssertTrue<
  ReturnType<typeof expect<Locator>> extends DomLocatorAssertions ? true : false
>;
type _PageAssertionsAssignable = AssertTrue<
  ReturnType<typeof expect<Page>> extends DomPageAssertions ? true : false
>;

export const assertPageHelper = (dom: DomExpect, page: Page): DomPageAssertions => dom(page);
export const assertLocatorHelper = (
  dom: DomExpect,
  locator: Locator
): DomLocatorAssertions => dom(locator);

type ScopedWalkSpec = "spec.a" | "spec.b";
const scopedPlaywright = createPlaywrightDialect<ScopedWalkSpec>();

export const registerWalkTypecheckExamples = (): void => {
  walk({
    name: "uses dom for web-first sync and run/want for final evidence",
    run: async ({ dom, page }) => {
      await page.goto("https://example.test/register");
      await dom(page).toHaveURL(/\/register/u);
      await dom(page).not.toHaveTitle("Error");
      await dom(page.locator("#account-title")).toBeVisible();
      await dom(page.locator("#error-banner")).not.toBeVisible();
      const url = new URL(page.url());
      return {
        path: url.pathname,
        title: (await page.locator("#account-title").textContent()) ?? "",
      };
    },
    spec: ["evidence.walk.single"],
    want: () => ({
      path: "/register",
      title: "Register",
    }),
  });

  walk({
    cases: ["/a", "/b"],
    name: "supports parameterized cases in walk",
    run: async ({ dom, page }, route) => {
      await page.goto(`https://example.test${route}`);
      await dom(page.locator("main")).toBeVisible();
      return { path: new URL(page.url()).pathname };
    },
    spec: ["evidence.walk.cases"],
    want: (route) => ({ path: route }),
  });

  scopedPlaywright.walk({
    name: "supports scoped spec unions via createPlaywrightDialect",
    run: async ({ dom, page }) => {
      await dom(page).toHaveURL(/\/scoped/u);
      return { url: page.url() };
    },
    spec: ["spec.a", "spec.b"],
    want: () => ({ url: "https://example.test/scoped" }),
  });
};
