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

  walk({
    cases: ["/a", "/b"],
    name: "accepts ReadonlyMap and ReadonlySet with nested readonly values in walk",
    run: async ({ dom, page }, route): Promise<{
      headers: Map<string, { values: string[] }>;
      sections: Set<{ id: string; classes: string[] }>;
    }> => {
      await page.goto(`https://example.test${route}`);
      await dom(page.locator("main")).toBeVisible();
      return {
        headers: new Map([["route", { values: [route] }]]),
        sections: new Set([{ classes: ["main"], id: route }]),
      };
    },
    spec: ["evidence.walk.collections"],
    want: (route): {
      readonly headers: ReadonlyMap<string, { readonly values: readonly string[] }>;
      readonly sections: ReadonlySet<{ readonly id: string; readonly classes: readonly string[] }>;
    } => ({
      headers: new Map([["route", { values: [route] } as const]]),
      sections: new Set([{ classes: ["main"], id: route } as const]),
    }),
  });
};
