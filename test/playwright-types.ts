import { createDialect } from "../src/index.js";
import { createPlaywrightDialect, walk } from "../src/playwright.js";
import type { WalkOptions } from "../src/playwright.js";

type CanonId = "evidence.walk.single" | "evidence.walk.cases";

export const registerWalkTypecheckExamples = (): void => {
  const defaultDialect = createDialect();
  const stringDialect = createDialect<string>();
  const defaultPlaywrightDialect = createPlaywrightDialect();
  const scopedPlaywrightDialect = createPlaywrightDialect<CanonId>();

  defaultDialect.property({
    cases: [1, 2],
    name: "default createDialect compiles",
    run: (n) => ({ value: n }),
    spec: ["evidence.dialect.default"],
    want: (n) => ({ value: n }),
  });

  stringDialect.property({
    cases: [1, 2],
    name: "explicit string createDialect compiles",
    run: (n) => ({ value: n }),
    spec: ["evidence.dialect.string"],
    want: (n) => ({ value: n }),
  });

  const legacyOptions: WalkOptions<{ readonly path: string }, { readonly path: string }, string> = {
    cases: ["/a", "/b"],
    name: "preserves existing WalkOptions<R, E, X> type parameter order",
    run: async ({ page }, route) => {
      await page.goto(`https://example.test${route}`);
      return { path: new URL(page.url()).pathname };
    },
    spec: ["evidence.walk.cases"],
    want: (route) => ({ path: route }),
  };

  defaultPlaywrightDialect.walk(legacyOptions);

  scopedPlaywrightDialect.walk({
    name: "scoped createPlaywrightDialect enforces CanonId union",
    run: async ({ dom, page }) => {
      await page.goto("https://example.test/register");
      await dom(page).toHaveURL(/\/register/u);
      return { path: new URL(page.url()).pathname };
    },
    spec: ["evidence.walk.single"],
    want: () => ({ path: "/register" }),
  });

  walk({
    name: "uses dom for web-first sync and run/want for final evidence",
    run: async ({ dom, page }) => {
      await page.goto("https://example.test/register");
      await dom(page).toHaveURL(/\/register/u);
      await dom(page).not.toHaveTitle("Error");
      await dom(page).toHaveScreenshot();
      await dom(page).toHaveScreenshot("register.png");
      await dom(page.locator("#account-title")).toBeVisible();
      await dom(page.locator("#x")).not.toBeVisible();
      await dom(page.locator("#x")).not.not.toBeVisible();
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
};
