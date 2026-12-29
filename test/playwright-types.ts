import { walk } from "../src/playwright.js";

export const registerWalkTypecheckExamples = (): void => {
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

  const walkUnionHelper = (n: number): { readonly n: number; readonly status: "ok" | "err" } => ({
    n,
    status: "ok",
  });

  const walkStringHelper = (n: number): { readonly n: number; readonly status: string } => ({
    n,
    status: "ok",
  });

  walk({
    cases: [1, 2],
    name: "accepts wider union helper return type in walk want",
    run: async (_ctx, n) => ({ n, status: "ok" }),
    spec: ["evidence.walk.wider-union"],
    want: (n) => walkUnionHelper(n),
  });

  walk({
    cases: [1, 2],
    name: "accepts wider string helper return type in walk want",
    run: async (_ctx, n) => ({ n, status: "ok" }),
    spec: ["evidence.walk.wider-string"],
    want: (n) => walkStringHelper(n),
  });
};
