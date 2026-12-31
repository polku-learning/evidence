# `@polku/evidence`

Zero-assertion `run`/`want` test dialect for TypeScript.

- **0 value-assertion APIs**: no `expect`, no `assert`, no `beforeAll`/`afterAll` exports.
- **Structural separation**: `run` returns concrete evidence; `want(x)` computes expected evidence from input `x` alone and cannot observe `world` or SUT output.
- **Compile-time sealing**: `Evidence<T>` rejects `undefined`, `void`, `null`, `boolean`, `symbol`, functions, `{}`, and `[]` at `tsc` time (`if (!r.ok) return;` and missing `want` fields fail to compile) when `strictNullChecks: true` is enabled.
- **Input isolation**: `property`, `scenario`, and `walk` deep-clone inputs for `run` and `want` while preserving prototypes, symbol keys, built-in containers, cyclic references, functions, symbols, and `fast-check`'s `[fc.cloneMethod]()` protocol. Generated `arb.commands()` and `arb.scheduler()` samples retain fast-check's execution/replay metadata for `run`; finite `cases` and the `want` input remain isolated. Class instances that rely on ES `#private` fields or exotic native internal slots cannot be cloned via `Object.create` and `Reflect.ownKeys`; implement `[fc.cloneMethod]()` on such classes or pass plain data.
- **Readonly built-in views**: `Immutable<T>` projects known Date, RegExp, URL, binary-view and Map/Set/Array mutators out of its public observation type, including nominal subclasses of those built-ins; custom methods are not made pure by a TypeScript projection. Expected evidence still requires the actual nominal output type, including asynchronous union expectations; collection entries and added fields are both checked.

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
  - `typescript`: `>=5.4.0` (optional; minimum TypeScript version required by published `.d.ts` declarations, which use built-in `NoInfer<T>`)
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
| `@polku/evidence` | `property`, `scenario`, `arb`, `createDialect` | `property`: synchronous only, requires `arb` or `cases` (`>= 2`). `scenario`: injects `world` into `run(world)` or `run(world, x, signal)` (cooperative `AbortSignal` aborted on timeout, cancellation, or boundary teardown), lazily enters its boundary on the first executed scenario and registers Vitest `afterAll` cleanup, and supports single run, `cases` (`>= 1`), or `arb`. |
| `@polku/evidence/harness` | `mintRuntimeBoundary` | Runner-agnostic (no Vitest import); mints a sealed `RuntimeBoundary` token from `{ kind, open, close? }` with lazy file-scoped `open(signal)` on first executed scenario (aborting `signal` before `close(world)` so worlds can reject post-close operations from in-flight continuations) and an optional `close(world)` callback; `run` and `close` receive the same awaited world, also for explicitly typed or generic async `open`. |
| `@polku/evidence/playwright` | `walk`, `createPlaywrightDialect` | Injects `{ page, dom, testInfo }` (`WalkContext`) where `dom` (`DomExpect`) narrows Playwright's Web-First `expect` strictly to `Locator \| Page` and `testInfo` (`WalkTestInfo`) exposes reporting/metadata without outcome-control methods (`fail`, `skip`, `fixme`, `slow`, `setTimeout`); supports single run or `cases` (`>= 1`), with final evidence verified by `{ run, want }`. Shared wrapper helpers may pass `caller: myHelper` to attribute Playwright source locations to the calling spec while active runner resolution remains independent. |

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

A legitimately empty collection belongs inside a meaningful observation record: for example, `run: (x) => ({ violations: checkMigrations(x) })` and `want: (x) => ({ violations: x.expectedViolations })`, with `expectedViolations: []` for a compliant case. Do not return the empty array directly.

For values whose internal slots cannot be cloned by this boundary, keep `cases` (or generated inputs) as plain data and reconstruct the value inside the callback. For example, with host-provided native or polyfilled `Temporal`, a case `{ at: "2027-02-01T10:00:00Z", expected: 1801476000000 }` uses `run: ({ at }) => ({ epoch: Temporal.Instant.from(at).epochMilliseconds })` and `want: ({ expected }) => ({ epoch: expected })`. For date-only inputs, pass an ISO date string and use `Temporal.PlainDate.from(date)` inside the callback in the same way.

When every member of a known finite registry or Cartesian product must be checked, use `cases` regardless of its size. `arb.constantFrom(...values)` samples values, and `arb.tuple` does not guarantee every combination. For example, `arb.tuple(arb.constantFrom("a", "b", "c", "d"), arb.boolean())` has only eight distinct inputs, so it cannot satisfy the 20-distinct-input requirement. Enumerate the eight pairs as `cases` instead. Use `arb` when generated sampling is the intended contract.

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

export {};
```

## Runtime Constraints & Curated `arb`

### Runner limits

- `MIN_DISTINCT = 20`: `property({ arb })` and `scenario({ arb })` require at least 20 distinct generated inputs (throwing `RangeError` otherwise; widen the arbitrary or use `cases` for small finite sets).
- `SCENARIO_RUNS = 20`: `scenario({ arb })` runs 20 fast-check iterations by default (`property({ arb })` uses fast-check's default of 100).
- `TOP_UP_BUDGET = 200`: duplicate-skip budget within a single `fc.check` pass (`maxSkipsPerRun`) used to skip already-seen inputs while reaching `MIN_DISTINCT` distinct inputs before throwing `RangeError`.
- `cases` minimums (snapshotted at registration so later caller-array mutation cannot drop cases):
  - `property({ cases })`: at least `2` items (`readonly [X, X, ...X[]]`, throws `RangeError` if `< 2`).
  - `scenario({ cases })`: at least `1` item (`readonly [X, ...X[]]`, throws `RangeError` if empty).
  - `walk({ cases })`: at least `1` item (`readonly [X, ...X[]]`, throws `RangeError` if empty).
- `timeout`: positive finite millisecond values enforce both runner timeouts and custom deadlines/fast-check interruption; `timeout: 0` disables the timeout consistently across `property`, `scenario`, and `walk`.

### Curated `arb` surface (39 keys)

`arb` exposes 39 curated `fast-check` arbitraries and combinators: `anything`, `array`, `asyncModelRun`, `base64String`, `bigInt`, `boolean`, `commands`, `constantFrom`, `date`, `dictionary`, `double`, `emailAddress`, `falsy`, `float`, `integer`, `json`, `jsonValue`, `letrec`, `mapToConstant`, `maxSafeInteger`, `modelRun`, `nat`, `noShrink`, `object`, `oneof`, `option`, `pre`, `record`, `scheduledModelRun`, `scheduler`, `set`, `string`, `stringMatching`, `subarray`, `tuple`, `uint8Array`, `uniqueArray`, `uuid`, `webUrl`.

- `fc.constant` is intentionally omitted to prevent degenerate single-value properties.
- `arb.constantFrom` requires at least 2 values (enforced at compile time and with a runtime `RangeError`).
- `arb.set` is bound to `fc.set`.

## Options & Exported Types

### Options

| API | Options |
|---|---|
| `property(options)` | `spec`, `name`, `arb` (with optional `seed?`) or `cases` (`>= 2`), `run`, `want`, `timeout?` |
| `scenario(options)` | `spec`, `name`, `boundary`, optional `arb` (with optional `seed?`) or `cases` (`>= 1`), `run`, `want`, `timeout?` |
| `mintRuntimeBoundary(options)` | `kind`, `open`, `close?` (optional) |
| `walk(options)` | `spec`, `name`, optional `cases` (`>= 1`), `run`, `want`, `timeout?`, `caller?` |

### Exported types

- `@polku/evidence`: `Arb`, `Arbitrary`, `AsyncUnionScenarioOptions`, `Dialect`, `Evidence`, `Immutable`, `NoExtraKeys`, `NonEmptySpec`, `PropertyOptions`, `RuntimeBoundary`, `ScenarioOptions`, `SpecId`, `SpecRegistry`, `SyncOnly`, `ValidSpec`, `ValidSpecArgs`, `WantBase`
- `@polku/evidence/harness`: `AsyncUnionBoundaryOptions`, `BoundaryOptions`, `RuntimeBoundary`, `ValidSpec`
- `@polku/evidence/playwright`: `AsyncUnionWalkOptions`, `DomExpect`, `DomMatchers`, `Evidence`, `Immutable`, `NoExtraKeys`, `NonEmptySpec`, `PlaywrightDialect`, `SyncOnly`, `WalkContext`, `WalkOptions`, `WalkTestInfo`, `WantBase`
