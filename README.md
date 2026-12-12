# `@polku/evidence`

Zero-assertion `run`/`want` test dialect for TypeScript.

- **0 value-assertion APIs**: no `expect`, no `assert`, no `beforeAll`/`afterAll` exports.
- **Structural separation**: `run` returns concrete evidence; `want(x)` computes expected evidence from input `x` alone and cannot observe `world` or SUT output.
- **Compile-time sealing**: `Evidence<T>` rejects `undefined`, `void`, `null`, `boolean`, `symbol`, functions, `{}`, and `[]` at `tsc` time (`if (!r.ok) return;` and missing `want` fields fail to compile) when `strictNullChecks: true` is enabled.

## Setup

Install `@polku/evidence` along with the optional test runner peer dependency you need:

```bash
npm install -D @polku/evidence vitest
# Optional: for browser walks via @polku/evidence/playwright
npm install -D @playwright/test
```

- **ESM-only**: `@polku/evidence` is published with `"type": "module"` and ESM-only `exports` (no CommonJS `require()` build). Use ESM in your project or test runner.
- **Optional peer dependencies**:
  - `vitest`: `>=4.0.0 <6` (optional; required for `@polku/evidence` `property` and `scenario`)
  - `@playwright/test`: `>=1.50.0 <2` (optional; required for `@polku/evidence/playwright` `walk`)
  - `@polku/evidence/harness` has no test-runner peer dependency.
- **TypeScript `strictNullChecks`**: Enable `"strictNullChecks": true` (or `"strict": true`) in `tsconfig.json`. Disabling `strictNullChecks` silently bypasses compile-time sealing for early returns (`if (!r.ok) return;`), `undefined`, and `null`, because TypeScript collapses `undefined` and `null` out of union types before `Evidence<T>` can reject them.

```json
{
  "compilerOptions": {
    "strict": true
  }
}
```

## Entrypoints

| Entrypoint | Exports | Capability boundary |
|---|---|---|
| `@polku/evidence` | `property`, `scenario`, `arb`, `createDialect` | `property`: synchronous only, requires `arb` or `cases` (`>= 2`). `scenario`: injects `world` into `run(world, x)` only, registers Vitest `beforeAll`/`afterAll` hooks for its boundary, and supports single run, `cases` (`>= 1`), or `arb`. |
| `@polku/evidence/harness` | `mintRuntimeBoundary` | Runner-agnostic (no Vitest import); mints a sealed `RuntimeBoundary` token from `{ kind, open, close? }` with lazy file-scoped `open()` and an optional `close(world)` callback. |
| `@polku/evidence/playwright` | `walk` | Injects `{ page, dom, testInfo }` (`WalkContext`) where `dom` (`DomExpect`) narrows Playwright's Web-First `expect` strictly to `Locator \| Page`; supports single run or `cases` (`>= 1`), with final evidence verified by `{ run, want }`. |

## Usage

### Synchronous `property` with `cases`

```ts
import { property } from "@polku/evidence";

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

### Synchronous `property` with `arb`, `seed`, and `timeout`

```ts
import { arb, property } from "@polku/evidence";

property({
  spec: ["math.spec.1"],
  name: "addition is commutative across generated integers",
  arb: arb.integer({ min: -1_000, max: 1_000 }),
  seed: 42,
  timeout: 5_000,
  run: (n) => ({ left: n + 7, right: 7 + n }),
  want: (n) => ({ left: n + 7, right: n + 7 }),
});
```

### Runtime-bounded `scenario`

```ts
import { mintRuntimeBoundary } from "@polku/evidence/harness";
import { scenario } from "@polku/evidence";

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
  seed: 7,
  timeout: 15_000,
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

### Parameterized `walk` with `cases` and `timeout`

```ts
import { walk } from "@polku/evidence/playwright";

walk({
  spec: ["account.walk.locales"],
  name: "landing page renders expected locale path",
  cases: ["en", "fi"],
  timeout: 30_000,
  run: async ({ page, dom }, locale) => {
    await page.goto(`/${locale}`);
    await dom(page.locator("main")).toBeVisible();
    return { path: new URL(page.url()).pathname };
  },
  want: (locale) => ({ path: `/${locale}` }),
});
```

### Pluggable `SpecId` union

```ts
import { createDialect } from "@polku/evidence";

type CanonId = "spec.a" | "spec.b";
export const { property, scenario, arb } = createDialect<CanonId>();
```

Or augment `SpecRegistry` globally so `property`, `scenario`, and `walk` all enforce your generated spec union:

```ts
declare module "@polku/evidence" {
  interface SpecRegistry {
    "spec.a": true;
    "spec.b": true;
  }
}

export {};
```

## Runtime Constraints & Curated `arb`

### Runner limits

- `MIN_DISTINCT = 20`: `property({ arb })` and `scenario({ arb })` require at least 20 distinct generated inputs (throwing `RangeError` otherwise; widen the arbitrary or use `cases` for small finite sets).
- `SCENARIO_RUNS = 20`: `scenario({ arb })` runs 20 fast-check iterations by default (`property({ arb })` uses fast-check's default of 100).
- `TOP_UP_BUDGET = 200`: when an `arb` run observes fewer than `MIN_DISTINCT` distinct inputs, up to 200 additional samples are drawn (using `seed + 1` if `seed` is provided) before throwing `RangeError`.
- `cases` minimums:
  - `property({ cases })`: at least `2` items (`readonly [X, X, ...X[]]`, throws `RangeError` if `< 2`).
  - `scenario({ cases })`: at least `1` item (`readonly [X, ...X[]]`, throws `RangeError` if empty).
  - `walk({ cases })`: at least `1` item (`readonly [X, ...X[]]`, throws `RangeError` if empty).

### Curated `arb` surface (39 keys)

`arb` exposes 39 curated `fast-check` arbitraries and combinators: `anything`, `array`, `asyncModelRun`, `base64String`, `bigInt`, `boolean`, `commands`, `constantFrom`, `date`, `dictionary`, `double`, `emailAddress`, `falsy`, `float`, `integer`, `json`, `jsonValue`, `letrec`, `mapToConstant`, `maxSafeInteger`, `modelRun`, `nat`, `noShrink`, `object`, `oneof`, `option`, `pre`, `record`, `scheduledModelRun`, `scheduler`, `set`, `string`, `stringMatching`, `subarray`, `tuple`, `uint8Array`, `uniqueArray`, `uuid`, `webUrl`.

- `fc.constant` is intentionally omitted to prevent degenerate single-value properties.
- `arb.constantFrom` requires at least 2 values (enforced at compile time and with a runtime `RangeError`).
- `arb.set` is an alias for `fc.uniqueArray`.

## Options & Exported Types

### Options

| API | Options |
|---|---|
| `property(options)` | `spec`, `name`, `arb` or `cases` (`>= 2`), `run`, `want`, `seed?`, `timeout?` |
| `scenario(options)` | `spec`, `name`, `boundary`, optional `arb` or `cases` (`>= 1`), `run`, `want`, `seed?`, `timeout?` |
| `mintRuntimeBoundary(options)` | `kind`, `open`, `close?` (optional) |
| `walk(options)` | `spec`, `name`, optional `cases` (`>= 1`), `run`, `want`, `timeout?` |

### Exported types

- `@polku/evidence`: `Dialect`, `Evidence`, `NonEmptySpec`, `PropertyOptions`, `RuntimeBoundary`, `ScenarioOptions`, `SpecId`, `SpecRegistry`
- `@polku/evidence/harness`: `BoundaryOptions`, `RuntimeBoundary`
- `@polku/evidence/playwright`: `DomExpect`, `WalkContext`, `WalkOptions`
