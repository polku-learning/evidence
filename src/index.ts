import * as fc from "fast-check";
import { afterAll, beforeAll, test } from "vitest";
import { arb } from "./arb.ts";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.ts";
import { assertEvidenceEqual } from "./compare.ts";
import { validateHeader } from "./types.ts";
import type {
  Evidence, Immutable, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SpecId, SpecRegistry,
} from "./types.ts";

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

const makeProperty =
  <Spec extends string>() =>
  <X, const R, const E extends Immutable<R>>(options: PropertyOptions<Spec, X, R, E>): void => {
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

const makeScenario =
  <Spec extends string>() =>
  <W, const R, const E extends Immutable<R>, X = void>(options: ScenarioOptions<Spec, W, X, R, E>): void => {
    const title = validateHeader(options.spec, options.name, "scenario");
    const ctrl = getController(options.boundary, options.name);
    let entered = false;
    beforeAll(async () => { await enterBoundary(ctrl); entered = true; });
    afterAll(async () => { if (entered) { entered = false; await leaveBoundary(ctrl); } });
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

export const createDialect = <Spec extends string = SpecId>() => ({
  arb,
  property: makeProperty<Spec>(),
  scenario: makeScenario<Spec>(),
});

export type Dialect<Spec extends string = SpecId> = ReturnType<typeof createDialect<Spec>>;
export const property = makeProperty<SpecId>();
export const scenario = makeScenario<SpecId>();
export { arb };
export type { Evidence, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SpecId, SpecRegistry };
