import * as fc from "fast-check";
import { afterAll, beforeAll, test } from "vitest";
import { arb } from "./arb.js";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.js";
import { SyncOnlyError, assertEvidenceEqual, isPromiseLike, prepareCase, stableKey, suppressRejection } from "./compare.js";
import { validateHeader } from "./types.js";
import type {
  AsyncUnionScenarioOptions, Evidence, Immutable, NoExtraKeys, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly, WantBase,
} from "./types.js";

export interface SpecRegistry {}

export type SpecId = keyof SpecRegistry extends never
  ? string
  : Extract<keyof SpecRegistry, string>;

const MIN_DISTINCT = 20;
const SCENARIO_RUNS = 20;
const TOP_UP_BUDGET = 200;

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

const addTest = (title: string, fn: () => void | Promise<void>, timeout: number | undefined): void => {
  if (timeout !== undefined) test(title, fn, timeout);
  else test(title, fn);
};

const runProperty = <Spec extends string, X, const R, const E extends WantBase<R>>(
  options: PropertyOptions<Spec, X, R, E>
): void => {
  const title = validateHeader(options.spec, options.name, "property");
  const check = (input: X): void => {
    const { sample, check: compare } = prepareCase(input, options.want);
    const actual = options.run(sample);
    if (isPromiseLike(actual)) {
      suppressRejection(actual);
      throw new SyncOnlyError("property() must be synchronous");
    }
    compare(actual);
  };
  if ("cases" in options && options.cases !== undefined) {
    if (options.cases.length < 2) throw new RangeError("property() cases requires at least 2 items");
    const cases = options.cases;
    addTest(title, () => { for (const input of cases) check(input); }, options.timeout);
    return;
  }
  const arbitrary = options.arb;
  if (!arbitrary) throw new TypeError("property() requires arb or cases");
  addTest(
    title,
    () => {
      const seen = new Set<string>();
      let fatalError: SyncOnlyError | undefined;
      fc.assert(
        fc.property(arbitrary, (input) => {
          if (fatalError !== undefined) return;
          seen.add(stableKey(input));
          try {
            check(input);
          } catch (error) {
            if (error instanceof SyncOnlyError) {
              fatalError = error;
              return;
            }
            throw error;
          }
        }),
        fcParams(undefined, options.seed)
      );
      if (fatalError !== undefined) throw fatalError;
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

const runScenario = <Spec extends string, W, R, E extends WantBase<Awaited<R>> & Immutable<Awaited<R>>, X = void>(
  options: ScenarioOptions<Spec, W, X, Awaited<R>, E> | AsyncUnionScenarioOptions<Spec, W, X, R, E>
): void => {
  const title = validateHeader(options.spec, options.name, "scenario");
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
    title,
    async () => {
      const world = await acquireBoundary(ctrl);
      if ("arb" in options && options.arb !== undefined) {
        const check = async (input: X): Promise<void> => {
          const { sample, check: compare } = prepareCase(input, options.want);
          compare(await options.run(world, sample));
        };
        const seen = new Set<string>();
        let fatalError: SyncOnlyError | undefined;
        await fc.assert(
          fc.asyncProperty(options.arb, async (input) => {
            if (fatalError !== undefined) return;
            seen.add(stableKey(input));
            try {
              await check(input);
            } catch (error) {
              if (error instanceof SyncOnlyError) {
                fatalError = error;
                return;
              }
              throw error;
            }
          }),
          fcParams(SCENARIO_RUNS, options.seed)
        );
        if (fatalError !== undefined) throw fatalError;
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
        for (const input of options.cases) {
          const { sample, check: compare } = prepareCase(input, options.want);
          compare(await options.run(world, sample));
        }
        return;
      }
      assertEvidenceEqual(await options.run(world), options.want());
    },
    options.timeout
  );
};

export interface Dialect<Spec extends string = SpecId> {
  readonly arb: typeof arb;
  property<X, const R, const E extends WantBase<R>>(options: PropertyOptions<Spec, X, R, E>): void;
  scenario<W, const R, const E extends WantBase<R>, X = void>(
    options: ScenarioOptions<Spec, W, X, R, E>
  ): void;
  scenario<W, const R, const E extends Immutable<Awaited<R>>, X = void>(
    options: AsyncUnionScenarioOptions<Spec, W, X, R, E>
  ): void;
}

export function createDialect<Spec extends string = SpecId>(): Dialect<Spec> {
  function dialectScenario<W, const R, const E extends WantBase<R>, X = void>(
    options: ScenarioOptions<Spec, W, X, R, E>
  ): void;
  function dialectScenario<W, const R, const E extends Immutable<Awaited<R>>, X = void>(
    options: AsyncUnionScenarioOptions<Spec, W, X, R, E>
  ): void;
  function dialectScenario<W, R, E extends WantBase<Awaited<R>> & Immutable<Awaited<R>>, X = void>(
    options: ScenarioOptions<Spec, W, X, Awaited<R>, E> | AsyncUnionScenarioOptions<Spec, W, X, R, E>
  ): void {
    runScenario<Spec, W, R, E, X>(options);
  }
  return {
    arb,
    property: (options) => { runProperty(options); },
    scenario: dialectScenario,
  };
}

export function property<X, const R, const E extends WantBase<R>>(
  options: PropertyOptions<SpecId, X, R, E>
): void {
  runProperty(options);
}

export function scenario<W, const R, const E extends WantBase<R>, X = void>(
  options: ScenarioOptions<SpecId, W, X, R, E>
): void;
export function scenario<W, const R, const E extends Immutable<Awaited<R>>, X = void>(
  options: AsyncUnionScenarioOptions<SpecId, W, X, R, E>
): void;
export function scenario<W, R, E extends WantBase<Awaited<R>> & Immutable<Awaited<R>>, X = void>(
  options: ScenarioOptions<SpecId, W, X, Awaited<R>, E> | AsyncUnionScenarioOptions<SpecId, W, X, R, E>
): void {
  runScenario<SpecId, W, R, E, X>(options);
}

export { arb };
export type {
  AsyncUnionScenarioOptions, Evidence, Immutable, NoExtraKeys, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly, WantBase,
};
