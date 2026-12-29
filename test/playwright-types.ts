import { createPlaywrightDialect, walk } from "../src/playwright.js";

type DemoWalkSpec = "evidence.walk.dialect.single" | "evidence.walk.dialect.cases";

const { walk: domainWalk } = createPlaywrightDialect<DemoWalkSpec>();

function customWalkHelper(name: string): void {
  walk({
    caller: customWalkHelper,
    name,
    run: async ({ page }) => ({ url: page.url() }),
    spec: ["evidence.walk.helper"],
    timeout: 5_000,
    want: () => ({ url: "https://example.test/" }),
  });
}

export const registerWalkTypecheckExamples = (): void => {
  customWalkHelper("supports caller boundary and pre-fixture timeout");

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

  domainWalk({
    name: "supports createPlaywrightDialect with typed spec IDs",
    run: async ({ page }) => ({ title: await page.title() }),
    spec: ["evidence.walk.dialect.single"],
    timeout: 10_000,
    want: () => ({ title: "Demo" }),
  });

  domainWalk({
    cases: [1, 2],
    name: "supports parameterized cases in createPlaywrightDialect",
    run: async (_ctx, value) => ({ doubled: value * 2 }),
    spec: ["evidence.walk.dialect.cases"],
    want: (value) => ({ doubled: value * 2 }),
  });
};
