import { createDialect } from "../src/index.js";
import { createPlaywrightDialect, walk } from "../src/playwright.js";
import type { WalkOptions } from "../src/playwright.js";

type CanonId = "evidence.walk.single" | "evidence.walk.cases";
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

type AssertEqual<A, B> =
  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : never;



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

  walk({
    name: "exposes reporting methods and metadata on WalkTestInfo",
    run: async ({ testInfo }) => {
      await testInfo.attach("trace", { body: "ok", contentType: "text/plain" });
      const outPath: string = testInfo.outputPath("a.txt");
      const snapPath: string = testInfo.snapshotPath("a.png");
      const title: string = testInfo.title;
      const annotationCount: number = testInfo.annotations.length;
      const attachmentCount: number = testInfo.attachments.length;
      return { annotationCount, attachmentCount, outPath, snapPath, title };
    },
    spec: ["evidence.walk.testinfo-reporting"],
    want: () => ({
      annotationCount: 0,
      attachmentCount: 0,
      outPath: "a.txt",
      snapPath: "a.png",
      title: "t",
    }),
  });
