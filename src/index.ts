import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as fc from "fast-check";
import type * as VitestModule from "vitest";
import { arb } from "./arb.ts";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.ts";
import { assertEvidenceEqual, stableKey } from "./compare.ts";
import { validateHeader } from "./types.ts";
import type {
  Evidence, Immutable, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions,
} from "./types.ts";

export interface SpecRegistry {}

export type SpecId = keyof SpecRegistry extends never
  ? string
  : Extract<keyof SpecRegistry, string>;

const VITEST_PEER_RANGE = ">=4.0.0 <6";
const MIN_DISTINCT = 20;
const SCENARIO_RUNS = 20;
const TOP_UP_BUDGET = 200;

type VitestApi = Pick<typeof VitestModule, "afterAll" | "beforeAll" | "test">;
const localRequire = createRequire(import.meta.url);
let cachedVitest: VitestApi | undefined;

const resolveVitestEntry = (req: NodeJS.Require): string => {
  const pkgPath = req.resolve("vitest/package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
    readonly exports?: {
      readonly "."?:
        | string
        | {
            readonly default?: string;
            readonly import?: string | { readonly default?: string };
          };
    };
    readonly module?: string;
  };
  const rootExport = pkg.exports?.["."];
  let entry: string | undefined;
  if (typeof rootExport === "string") {
    entry = rootExport;
  } else if (rootExport !== undefined) {
    if (typeof rootExport.import === "string") {
      entry = rootExport.import;
    } else if (typeof rootExport.import?.default === "string") {
      entry = rootExport.import.default;
    } else if (typeof rootExport.default === "string") {
      entry = rootExport.default;
    }
  }
  return path.resolve(path.dirname(pkgPath), entry ?? pkg.module ?? "./dist/index.js");
};

const loadVitest = (caller: "property" | "scenario"): VitestApi => {
  if (cachedVitest !== undefined) return cachedVitest;
  const cwdManifest = path.join(process.cwd(), "package.json");
  let resolved: VitestApi | undefined;
  let cause: unknown;
  if (existsSync(cwdManifest)) {
    try {
      const cwdRequire = createRequire(cwdManifest);
      resolved = cwdRequire(resolveVitestEntry(cwdRequire)) as VitestApi;
    } catch {
      // Fall through to package-local resolution.
    }
  }
  if (resolved === undefined) {
    try {
      resolved = localRequire(resolveVitestEntry(localRequire)) as VitestApi;
    } catch (err) {
      cause = err;
    }
  }
  if (resolved === undefined) {
    throw new Error(
      `${caller}() requires optional peer dependency "vitest" (${VITEST_PEER_RANGE}). Install it with your package manager (e.g., npm install -D vitest).`,
      { cause }
    );
  }
  cachedVitest = resolved;
  return resolved;
};

const isPromiseLike = (v: unknown): v is PromiseLike<unknown> =>
  (typeof v === "object" || typeof v === "function") && v !== null && "then" in v && typeof (v as { then?: unknown }).then === "function";

const fcParams = (numRuns: number | undefined, seed: number | undefined): fc.Parameters<unknown[]> => {
  const params: fc.Parameters<unknown[]> = {};
  if (numRuns !== undefined) params.numRuns = numRuns;
  if (seed !== undefined) params.seed = seed;
  return params;
};

const assertMinDistinct = (distinctCount: number, kind: string, name: string): void => {
  if (distinctCount < MIN_DISTINCT) {
    throw new RangeError(
      `${kind} "${name}" observed only ${distinctCount} distinct arb inputs (minimum ${MIN_DISTINCT}); widen the arbitrary or use cases for small finite sets.`
    );
  }
};

const addTest = (
  testFn: VitestApi["test"],
  title: string,
  fn: () => void | Promise<void>,
  timeout: number | undefined
): void => {
  if (timeout !== undefined) testFn(title, fn, timeout);
  else testFn(title, fn);
};

const runProperty = <Spec extends string, X, const R, const E extends Immutable<R>>(
  options: PropertyOptions<Spec, X, R, E>
): void => {
  const title = validateHeader(options.spec, options.name, "property");
  const { test } = loadVitest("property");
  const check = (input: X): void => {
    const actual = options.run(input);
    if (isPromiseLike(actual)) throw new TypeError("property() must be synchronous");
    assertEvidenceEqual(actual, options.want(input), input);
  };
  if ("cases" in options && options.cases !== undefined) {
    if (options.cases.length < 2) throw new RangeError("property() cases requires at least 2 items");
    const cases = options.cases;
    addTest(test, title, () => { for (const input of cases) check(input); }, options.timeout);
    return;
  }
  const arbitrary = options.arb;
  if (!arbitrary) throw new TypeError("property() requires arb or cases");
  addTest(
    test,
    title,
    () => {
      const seen = new Set<string>();
      fc.assert(
        fc.property(arbitrary, (input) => {
          seen.add(stableKey(input));
          check(input);
        }),
        fcParams(undefined, options.seed)
      );
      if (seen.size < MIN_DISTINCT) {
        const extra = fc.sample(arbitrary, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
        for (const input of extra) {
          const key = stableKey(input);
          if (seen.has(key)) continue;
          seen.add(key);
          check(input);
          if (seen.size >= MIN_DISTINCT) break;
        }
      }
      assertMinDistinct(seen.size, "property", options.name);
    },
    options.timeout
  );
};

const runScenario = <Spec extends string, W, const R, const E extends Immutable<R>, X = void>(
  options: ScenarioOptions<Spec, W, X, R, E>
): void => {
  const title = validateHeader(options.spec, options.name, "scenario");
  const { afterAll, beforeAll, test } = loadVitest("scenario");
  const ctrl = getController(options.boundary, options.name);
  let entered = false;
  const openHook = async (): Promise<void> => {
    entered = true;
    try {
      await enterBoundary(ctrl);
    } catch (error) {
      entered = false;
      throw error;
    }
  };
  const closeHook = async (): Promise<void> => {
    if (!entered) return;
    entered = false;
    await leaveBoundary(ctrl);
  };
  if (options.timeout !== undefined) {
    beforeAll(openHook, options.timeout);
    afterAll(closeHook, options.timeout);
  } else {
    beforeAll(openHook);
    afterAll(closeHook);
  }
  addTest(
    test,
    title,
    async () => {
      const world = await acquireBoundary(ctrl);
      if ("arb" in options && options.arb !== undefined) {
        const seen = new Set<string>();
        const check = async (input: X): Promise<void> => {
          assertEvidenceEqual(await options.run(world, input), options.want(input), input);
        };
        await fc.assert(
          fc.asyncProperty(options.arb, async (input) => {
            seen.add(stableKey(input));
            await check(input);
          }),
          fcParams(SCENARIO_RUNS, options.seed)
        );
        if (seen.size < MIN_DISTINCT) {
          const extra = fc.sample(options.arb, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
          for (const input of extra) {
            const key = stableKey(input);
            if (seen.has(key)) continue;
            seen.add(key);
            await check(input);
            if (seen.size >= MIN_DISTINCT) break;
          }
        }
        assertMinDistinct(seen.size, "scenario", options.name);
        return;
      }
      if ("cases" in options && options.cases !== undefined) {
        if (options.cases.length === 0) throw new RangeError("scenario() cases requires at least 1 item");
        for (const input of options.cases) assertEvidenceEqual(await options.run(world, input), options.want(input), input);
        return;
      }
      assertEvidenceEqual(await options.run(world, undefined as X), options.want(undefined as X));
    },
    options.timeout
  );
};

export interface Dialect<Spec extends string = SpecId> {
  readonly arb: typeof arb;
  property<X, const R, const E extends Immutable<R>>(options: PropertyOptions<Spec, X, R, E>): void;
  scenario<W, const R, const E extends Immutable<R>, X = void>(options: ScenarioOptions<Spec, W, X, R, E>): void;
}

export function createDialect<Spec extends string = SpecId>(): Dialect<Spec> {
  return {
    arb,
    property: (options) => { runProperty(options); },
    scenario: (options) => { runScenario(options); },
  };
}

export function property<X, const R, const E extends Immutable<R>>(
  options: PropertyOptions<SpecId, X, R, E>
): void {
  runProperty(options);
}

export function scenario<W, const R, const E extends Immutable<R>, X = void>(
  options: ScenarioOptions<SpecId, W, X, R, E>
): void {
  runScenario(options);
}

export { arb };
export type { Evidence, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions };
