import { walk } from "../src/playwright.js";

type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : never;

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

  const roleCases = [{ role: "admin" }, { role: "user" }] as const;
  type RoleCase = { readonly role: "admin" } | { readonly role: "user" };

  walk({
    cases: roleCases,
    name: "supports as const case table in walk",
    run: async ({ page }, x) => {
      const _check: AssertEqual<typeof x, RoleCase> = true;
      void _check;
      await page.goto(`https://example.test/${x.role}`);
      return { role: x.role };
    },
    spec: ["evidence.walk.const-cases"],
    want: (x) => {
      const _check: AssertEqual<typeof x, RoleCase> = true;
      void _check;
      return { role: x.role };
    },
  });

  walk({
    cases: [1, "a"],
    name: "supports inline mixed literal tuple cases in walk",
    run: async ({ page }, x) => {
      const _check: AssertEqual<typeof x, string | number> = true;
      void _check;
      await page.goto(`https://example.test/${String(x)}`);
      return { text: String(x) };
    },
    spec: ["evidence.walk.mixed-cases"],
    want: (x) => ({ text: String(x) }),
  });

  walk({
    cases: [{ kind: "a", a: 1 }, { kind: "b", b: "x" }],
    name: "supports inline disjoint object cases in walk",
    run: async ({ page }, x) => {
      const segment = "a" in x ? String(x.a) : x.b;
      await page.goto(`https://example.test/${segment}`);
      return { value: segment };
    },
    spec: ["evidence.walk.disjoint-cases"],
    want: (x) => ({ value: "a" in x ? String(x.a) : x.b }),
  });
};
