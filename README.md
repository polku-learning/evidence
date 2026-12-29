# `@polku/evidence`

Zero-assertion `run`/`want` test dialect for TypeScript.

- **0 value-assertion APIs**: no `expect`, no `assert`, no `beforeAll`/`afterAll` exports.
- **Structural separation**: `run` returns concrete evidence; `want(x)` computes expected evidence from input `x` alone and cannot observe `world` or SUT output.
- **Compile-time sealing**: `Evidence<T>` rejects `undefined`, `void`, `null`, `boolean`, `symbol`, functions, `{}`, and `[]` at `tsc` time (`if (!r.ok) return;` and missing `want` fields fail to compile).
- **Input isolation**: `property`, `scenario`, and `walk` deep-clone inputs for `run` and `want` while preserving prototypes, symbol keys, built-in containers, cyclic references, functions, symbols, and `fast-check`'s `[fc.cloneMethod]()` protocol. Class instances that rely on ES `#private` fields or exotic native internal slots cannot be cloned via `Object.create` and `Reflect.ownKeys`; implement `[fc.cloneMethod]()` on such classes or pass plain data.

## Entrypoints

| Entrypoint | Exports | Capability boundary |
|---|---|---|
| `@polku/evidence` | `property`, `scenario`, `arb`, `createDialect` | `property`: synchronous only, requires `arb` or `cases` (`>= 2`). `scenario`: injects `world` into `run(world, x)` only; supports single run, `cases`, or `arb`. |
| `@polku/evidence/harness` | `mintRuntimeBoundary` | Lazy file-scoped `open()` on first executed scenario + automatic `close(world)` registered internally on Vitest `afterAll`. |
| `@polku/evidence/playwright` | `walk`, `createPlaywrightDialect` | Injects `{ page, dom, testInfo }` where `dom` narrows Playwright's Web-First `expect` strictly to `Locator \| Page`; final evidence is verified by `{ run, want }`. |

## Usage

### Synchronous `property`

```ts
import { arb, property } from "@polku/evidence";

property({
  spec: ["billing.spec.1"],
  name: "result chaining returns failure object on early exit",
  cases: [1, 5, 42],
  run: (n) => {
    const first = parsePositive(n);
    if (!first.ok) return { step: "first", first };
    return { step: "done", value: first.value * 2 };
  },
  want: (n) => ({ step: "done", value: n * 2 }),
});
```

### Runtime-bounded `scenario`

```ts
import { mintRuntimeBoundary } from "@polku/evidence/harness";
import { arb, scenario } from "@polku/evidence";

const dbBoundary = mintRuntimeBoundary({
  kind: "pg",
  open: async () => startDb(),
  close: async (db) => db.close(),
});

scenario({
  spec: ["lessons.spec.7.3"],
  name: "projects dynamic IDs to role tokens for readable diffs",
  boundary: dbBoundary,
  arb: gateSpecArb,
  run: async (db, c) => {
    const lesson = await db.seed(c);
    const tag = (id: string) => (id === lesson.supporterId ? ":supporter" : id);
    return {
      outcome: await db.press(lesson),
      notified: (await db.notificationsOf(lesson.id)).map(tag),
    };
  },
  want: (c) => ({
    outcome: expectedOutcome(c),
    notified: expectedOutcome(c).ok ? [":supporter"] : [],
  }),
});
```

### Browser `walk`

```ts
import { walk } from "@polku/evidence/playwright";

walk({
  spec: ["account.walk.register"],
  name: "visitor registers and lands on verification page",
  run: async ({ page, dom }) => {
    await page.goto("/register");
    await page.locator("#email").fill("visitor@example.com");
    await page.locator("button[type=submit]").click();
    await dom(page).toHaveURL(/\/verify-email\?registered=1/u);
    await dom(page.locator("#account-title")).toBeVisible();
    const url = new URL(page.url());
    return { path: url.pathname, registered: url.searchParams.get("registered") };
  },
  want: () => ({ path: "/verify-email", registered: "1" }),
});
```

### Pluggable `SpecId` union

```ts
// Unit and scenario tests (@polku/evidence)
import { createDialect } from "@polku/evidence";

type CanonId = "spec.a" | "spec.b";
export const { property, scenario, arb } = createDialect<CanonId>();
```

```ts
// Browser tests (@polku/evidence/playwright)
import { createPlaywrightDialect } from "@polku/evidence/playwright";

type CanonId = "spec.a" | "spec.b";
export const { walk } = createPlaywrightDialect<CanonId>();
```

Or augment `SpecRegistry` globally so `property`, `scenario`, and `walk` all enforce your generated spec union:

```ts
declare module "@polku/evidence" {
  interface SpecRegistry {
    "spec.a": true;
    "spec.b": true;
  }
}
```
