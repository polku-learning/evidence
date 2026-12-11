import * as fc from "fast-check";
import { afterAll, beforeAll, test } from "vitest";
import { arb } from "./arb.ts";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.ts";
import { assertEvidenceEqual } from "./compare.ts";
import { validateHeader } from "./types.ts";
import type {
  Evidence, Immutable, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions,
} from "./types.ts";

export interface SpecRegistry {}

export type SpecId = keyof SpecRegistry extends never
  ? string
  : Extract<keyof SpecRegistry, string>;

const isPromiseLike = (v: unknown): v is PromiseLike<unknown> =>
  (typeof v === "object" || typeof v === "function") && v !== null && "then" in v && typeof (v as { then?: unknown }).then === "function";

const fcParams = (numRuns: number | undefined, seed: number | undefined): fc.Parameters<unknown[]> => {
  const params: fc.Parameters<unknown[]> = {};
  if (numRuns !== undefined) params.numRuns = numRuns;
  if (seed !== undefined) params.seed = seed;
  return params;
};

const addTest = (title: string, fn: () => void | Promise<void>, timeout: number | undefined): void => {
  if (timeout !== undefined) test(title, fn, timeout);
  else test(title, fn);
};

const runProperty = <Spec extends string, X, const R, const E extends Immutable<R>>(
  options: PropertyOptions<Spec, X, R, E>
): void => {
  const title = validateHeader(options.spec, options.name, "property");
  const check = (input: X): void => {
    const actual = options.run(input);
    if (isPromiseLike(actual)) throw new TypeError("property() must be synchronous");
    assertEvidenceEqual(actual, options.want(input), input);
  };
  if ("cases" in options && options.cases !== undefined) {
    if (options.cases.length < 2) throw new RangeError("property() cases requires at least 2 items");
    const cases = options.cases;
    addTest(title, () => { for (const input of cases) check(input); }, options.timeout);
    return;
  }
  const arbitrary = options.arb;
  if (!arbitrary) throw new TypeError("property() requires arb or cases");
  addTest(title, () => { fc.assert(fc.property(arbitrary, check), fcParams(options.numRuns, options.seed)); }, options.timeout);
};

const runScenario = <Spec extends string, W, const R, const E extends Immutable<R>, X = void>(
  options: ScenarioOptions<Spec, W, X, R, E>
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
        await fc.assert(
          fc.asyncProperty(options.arb, async (input) => {
            assertEvidenceEqual(await options.run(world, input), options.want(input), input);
          }),
          fcParams(options.numRuns, options.seed)
        );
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
