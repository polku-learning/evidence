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

  const thenable = <T>(value: T): PromiseLike<T> => ({
    then: (onfulfilled) => Promise.resolve(value).then(onfulfilled),
  });

  walk({
    cases: [true, false],
    name: "accepts branching Promise<A> | Promise<B> unions in walk",
    run: ({ page }, ok) =>
      ok
        ? page.title().then((title) => ({ outcome: "ok" as const, title }))
        : Promise.resolve({ code: "NO_TITLE" as const, outcome: "err" as const }),
    spec: ["evidence.walk.promise-union"],
    want: (ok) =>
      ok
        ? { outcome: "ok", title: "Home" }
        : { code: "NO_TITLE", outcome: "err" },
  });

  walk({
    cases: [true, false],
    name: "accepts mixed sync and async A | Promise<B> returns in walk",
    run: ({ page }, immediate) =>
      immediate
        ? { cached: true as const, url: page.url() }
        : page.title().then((title) => ({ cached: false as const, title })),
    spec: ["evidence.walk.mixed-sync-async"],
    want: (immediate) =>
      immediate
        ? { cached: true, url: "https://example.test" }
        : { cached: false, title: "Home" },
  });

  walk({
    name: "accepts PromiseLike<T> thenables in walk",
    run: ({ page }) => thenable({ url: page.url() }),
    spec: ["evidence.walk.thenable"],
    want: () => ({ url: "https://example.test" }),
  });
};
