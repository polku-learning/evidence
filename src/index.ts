import * as fc from "fast-check";
import { afterAll, test } from "vitest";
import type { TestContext } from "vitest";
import { arb, type Arb } from "./arb.js";
import { type BoundaryLease, enterBoundary, getController, leaveBoundary } from "./boundary-store.js";
import { SyncOnlyError, assertEvidenceEqual, isPromiseLike, prepareCase, stableKey, suppressRejection } from "./compare.js";
import { isDeepStrictEqual } from "node:util";
import { validateHeader } from "./types.js";
import type {
  AsyncUnionScenarioOptions, Evidence, ExactWantBase, Immutable, NoExtraKeys, NonBlankSpec, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly, ValidSpec, ValidSpecArgs, WantBase,
} from "./types.js";

export interface SpecRegistry {}

export type SpecId = [NonBlankSpec<Extract<keyof SpecRegistry, string>>] extends [never]
  ? string
  : NonBlankSpec<Extract<keyof SpecRegistry, string>>;

const MIN_DISTINCT = 20;
const SCENARIO_RUNS = 20;
const DEFAULT_PROPERTY_RUNS = 100;
const TOP_UP_BUDGET = 200;

const interruptOnSignal = (signal: AbortSignal): fc.UniversalPlugin => () => {
  let abortPromise: Promise<fc.PreconditionFailure> | undefined;
  let onAbort: (() => void) | undefined;
  const getAbortPromise = (): Promise<fc.PreconditionFailure> => {
    if (!abortPromise) {
      abortPromise = new Promise<fc.PreconditionFailure>((resolve) => {
        if (signal.aborted) {
          resolve(new fc.PreconditionFailure(true));
          return;
        }
        onAbort = () => resolve(new fc.PreconditionFailure(true));
        signal.addEventListener("abort", onAbort, { once: true });
      });
    }
    return abortPromise;
  };
  return {
    afterAll: () => {
      if (onAbort) {
        signal.removeEventListener("abort", onAbort);
        onAbort = undefined;
      }
    },
    decorateRun: (nestedRun) => (value) => {
      if (signal.aborted) return new fc.PreconditionFailure(true);
      const runOut = nestedRun(value);
      if (!isPromiseLike(runOut)) return runOut;
      suppressRejection(runOut);
      return Promise.race([runOut, getAbortPromise()]);
    },
  };
};

const hasPositiveTimeout = (timeout: number | undefined): timeout is number =>
  timeout !== undefined && Number.isFinite(timeout) && timeout > 0;

const awaitWithSignal = <T>(value: T | PromiseLike<T>, signal: AbortSignal): Promise<T> => {
  if (!isPromiseLike(value)) return Promise.resolve(value);
  if (signal.aborted) {
    suppressRejection(value);
    return Promise.reject(signal.reason ?? new Error("Operation aborted"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      suppressRejection(value);
      reject(signal.reason ?? new Error("Operation aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    Promise.resolve(value).then(
      (result) => {
        signal.removeEventListener("abort", onAbort);
        resolve(result);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
};

const fcParams = (
  numRuns: number | undefined,
  seed: number | undefined,
  timeout: number | undefined,
  signal: AbortSignal | undefined
): fc.Parameters<unknown[]> => {
  const effectiveRuns = numRuns ?? fc.readConfigureGlobal().numRuns ?? DEFAULT_PROPERTY_RUNS;
  const params: fc.Parameters<unknown[]> = {
    maxSkipsPerRun: Math.max(1, Math.ceil(TOP_UP_BUDGET / effectiveRuns)),
  };
  if (numRuns !== undefined) params.numRuns = numRuns;
  if (seed !== undefined) params.seed = seed;
  const plugins: fc.UniversalPlugin[] = [];
  if (hasPositiveTimeout(timeout)) plugins.push(fc.interruptAfterTimeLimit(timeout, { failOnInterrupt: true }));
  if (signal !== undefined) plugins.push(interruptOnSignal(signal));
  if (plugins.length > 0) params.plugins = plugins;
  return params;
};

const throwIfCancelled = (signal: AbortSignal, deadline: number | undefined, timeoutMs: number | undefined): void => {
  signal.throwIfAborted();
  if (deadline !== undefined && performance.now() >= deadline) {
    throw new Error(`Test timed out after ${timeoutMs}ms`);
  }
};

const assertMinDistinct = (distinctCount: number, kind: string, name: string): void => {
  if (distinctCount < MIN_DISTINCT) {
    throw new RangeError(
      `${kind} "${name}" observed only ${distinctCount} distinct arb inputs (minimum ${MIN_DISTINCT}); widen the arbitrary or use cases for small finite sets.`
    );
  }
};

const reportCheckResult = <Ts>(
  out: fc.RunDetails<Ts>,
  distinctCount: number,
  kind: string,
  name: string,
  message: string | undefined
): void => {
  if (!out.failed) {
    assertMinDistinct(distinctCount, kind, name);
    return;
  }
  if (out.counterexample === null && distinctCount < MIN_DISTINCT) {
    assertMinDistinct(distinctCount, kind, name);
  }
  const cause = out.errorInstance;
  const err = new Error(message ?? `${kind} "${name}" failed`, cause !== undefined ? { cause } : undefined);
  throw err;
};

const addTest = (title: string, fn: (ctx: TestContext) => void | Promise<void>, timeout: number | undefined): void => {
  if (timeout !== undefined) test(title, fn, timeout);
  else test(title, fn);
};

const validateInputOptions = (
  options: { readonly arb?: unknown; readonly cases?: unknown; readonly seed?: unknown },
  kind: "property" | "scenario"
): void => {
  const hasArb = "arb" in options && options.arb !== undefined;
  const hasCases = "cases" in options && options.cases !== undefined;
  if (hasArb && hasCases) {
    throw new TypeError(`${kind}() cannot specify both arb and cases`);
  }
  if (!hasArb && "seed" in options && options.seed !== undefined) {
    throw new TypeError(`${kind}() seed requires arb`);
  }
};

const runProperty = <Spec extends string, X, R, E extends WantBase<R>>(
  options: PropertyOptions<Spec, X, R, E>
): void => {
  const title = validateHeader(options.spec, options.name, "property");
  validateInputOptions(options, "property");
  const check = (input: X, source: "cases" | "arb"): void => {
    const { sample, check: compare } = prepareCase(input, options.want, source);
    const actual = options.run(sample);
    if (isPromiseLike(actual)) {
      suppressRejection(actual);
      throw new SyncOnlyError("property() must be synchronous");
    }
    compare(actual);
  };
  if ("cases" in options && options.cases !== undefined) {
    const cases = Array.from(options.cases);
    if (cases.length < 2) throw new RangeError("property() cases requires at least 2 items");
    for (let i = 0; i < cases.length; i += 1) {
      for (let j = i + 1; j < cases.length; j += 1) {
        const a = cases[i] as object | null;
        const b = cases[j] as object | null;
        const opaquePair = typeof a === "object" && typeof b === "object" && a !== null && b !== null && a !== b && Reflect.ownKeys(a).filter((k) => Object.getOwnPropertyDescriptor(a, k)?.enumerable).length === 0 && Reflect.ownKeys(b).filter((k) => Object.getOwnPropertyDescriptor(b, k)?.enumerable).length === 0 && Object.getPrototypeOf(a) !== Object.prototype && Object.getPrototypeOf(b) !== Object.prototype;
        if (!opaquePair && isDeepStrictEqual(cases[i], cases[j])) throw new RangeError("property() cases requires at least 2 distinct inputs");
      }
    }
    addTest(
      title,
      (ctx) => {
        const deadline = hasPositiveTimeout(options.timeout) ? performance.now() + options.timeout : undefined;
        let executed = 0;
        for (const input of cases) {
          throwIfCancelled(ctx.signal, deadline, options.timeout);
          check(input, "cases");
          executed += 1;
        }
        if (executed < 2) throw new RangeError("property() cases requires at least 2 items");
      },
      options.timeout
    );
    return;
  }
  const arbitrary = options.arb;
  if (!arbitrary) throw new TypeError("property() requires arb or cases");
  addTest(
    title,
    (ctx) => {
      const deadline = hasPositiveTimeout(options.timeout) ? performance.now() + options.timeout : undefined;
      const seen = new Set<string>();
      let failed = false;
      let fatalError: SyncOnlyError | undefined;
      const out = fc.check(
        fc.property(arbitrary, (input) => {
          if (fatalError !== undefined) return;
          if (ctx.signal.aborted || (deadline !== undefined && performance.now() >= deadline)) {
            throw new fc.PreconditionFailure(true);
          }
          const runCheck = (): void => {
            try {
              check(input, "arb");
            } catch (error) {
              if (error instanceof SyncOnlyError) {
                fatalError = error;
                return;
              }
              if (!fc.PreconditionFailure.isFailure(error)) {
                failed = true;
              }
              throw error;
            }
          };
          if (!failed && seen.size < MIN_DISTINCT) {
            const key = stableKey(input);
            fc.pre(!seen.has(key));
            runCheck();
            if (fatalError === undefined) seen.add(key);
            return;
          }
          runCheck();
        }),
        fcParams(undefined, options.seed, options.timeout, ctx.signal)
      );
      if (fatalError !== undefined) throw fatalError;
      throwIfCancelled(ctx.signal, deadline, options.timeout);
      reportCheckResult(
        out,
        seen.size,
        "property",
        options.name,
        out.failed ? fc.defaultReportMessage(out) : undefined
      );
    },
    options.timeout
  );
};

const runScenario = <Spec extends string, W, R, E extends WantBase<Awaited<R>> & ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
  options: ScenarioOptions<Spec, W, X, Awaited<R>, E> | AsyncUnionScenarioOptions<Spec, W, X, R, E>
): void => {
  const title = validateHeader(options.spec, options.name, "scenario");
  validateInputOptions(options, "scenario");
  const cases = "cases" in options && options.cases !== undefined ? Array.from(options.cases) : undefined;
  if (cases !== undefined && cases.length === 0) {
    throw new RangeError("scenario() cases requires at least 1 item");
  }
  const ctrl = getController(options.boundary, options.name);
  let lease: BoundaryLease<W> | undefined;
  const closeHook = async (): Promise<void> => {
    const activeLease = lease;
    if (!activeLease) return;
    lease = undefined;
    await leaveBoundary(ctrl, activeLease);
  };
  afterAll(closeHook);
  addTest(
    title,
    async (ctx) => {
      const deadline = hasPositiveTimeout(options.timeout) ? performance.now() + options.timeout : undefined;
      const runAbort = new AbortController();
      const timer = hasPositiveTimeout(options.timeout)
        ? setTimeout(() => {
            if (!runAbort.signal.aborted) {
              runAbort.abort(new Error(`Test timed out after ${options.timeout}ms`));
            }
          }, options.timeout)
        : undefined;
      if (timer && typeof timer === "object" && "unref" in timer && typeof timer.unref === "function") {
        timer.unref();
      }
      try {
        let activeLease = lease;
        let world: W;
        if (activeLease) {
          world = await activeLease.span.opening;
        } else {
          activeLease = enterBoundary(ctrl);
          lease = activeLease;
          try {
            world = await activeLease.ready;
          } catch (error) {
            if (lease === activeLease) lease = undefined;
            throw error;
          }
        }
        const signal = AbortSignal.any([ctx.signal, activeLease.signal, runAbort.signal]);
        throwIfCancelled(signal, deadline, options.timeout);
        if ("arb" in options && options.arb !== undefined) {
          const check = async (input: X): Promise<void> => {
            const { sample, check: compare } = prepareCase(input, options.want, "arb");
            compare(await awaitWithSignal(options.run(world, sample, signal), signal));
          };
          const seen = new Set<string>();
          let failed = false;
          let fatalError: SyncOnlyError | undefined;
          const out = await fc.check(
            fc.asyncProperty(options.arb, async (input) => {
              if (fatalError !== undefined) return;
              if (signal.aborted || (deadline !== undefined && performance.now() >= deadline)) {
                throw new fc.PreconditionFailure(true);
              }
              const runCheck = async (): Promise<void> => {
                try {
                  await check(input);
                } catch (error) {
                  if (error instanceof SyncOnlyError) {
                    fatalError = error;
                    return;
                  }
                  if (signal.aborted) {
                    throw new fc.PreconditionFailure(true);
                  }
                  if (!fc.PreconditionFailure.isFailure(error)) {
                    failed = true;
                  }
                  throw error;
                }
              };
              if (!failed && seen.size < MIN_DISTINCT) {
                const key = stableKey(input);
                fc.pre(!seen.has(key));
                await runCheck();
                if (fatalError === undefined) seen.add(key);
                return;
              }
              await runCheck();
            }),
            fcParams(SCENARIO_RUNS, options.seed, options.timeout, signal)
          );
          if (fatalError !== undefined) throw fatalError;
          throwIfCancelled(signal, deadline, options.timeout);
          reportCheckResult(
            out,
            seen.size,
            "scenario",
            options.name,
            out.failed ? await fc.asyncDefaultReportMessage(out) : undefined
          );
          return;
        }
        if (cases !== undefined && "cases" in options && options.cases !== undefined) {
          let executed = 0;
          for (const input of cases) {
            throwIfCancelled(signal, deadline, options.timeout);
            const { sample, check: compare } = prepareCase(input, options.want, "cases");
            compare(await awaitWithSignal(options.run(world, sample, signal), signal));
            executed += 1;
          }
          if (executed < 1) throw new RangeError("scenario() cases requires at least 1 item");
          return;
        }
        const singleRun = options.run as (w: W, s: AbortSignal) => Awaited<R> | PromiseLike<Awaited<R>>;
        const singleWant = options.want as () => unknown;
        const expected = singleWant();
        assertEvidenceEqual(await awaitWithSignal(singleRun(world, signal), signal), expected);
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        if (!runAbort.signal.aborted) {
          runAbort.abort(new Error("Scenario run ended"));
        }
      }
    },
    options.timeout
  );
};

export interface Dialect<Spec extends string = SpecId> {
  readonly arb: Arb;
  property<X, const R, const E extends WantBase<R>>(options: PropertyOptions<Spec, X, R, E>): void;
  scenario<W, const R, const E extends WantBase<R>, X = void>(
    options: ScenarioOptions<Spec, W, X, R, E>
  ): void;
  scenario<W, const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
    options: AsyncUnionScenarioOptions<Spec, W, X, R, E>
  ): void;
}

export function createDialect<Spec extends string = SpecId>(
  ..._guard: ValidSpecArgs<Spec>
): Dialect<Spec> {
  function dialectScenario<W, const R, const E extends WantBase<R>, X = void>(
    options: ScenarioOptions<Spec, W, X, R, E>
  ): void;
  function dialectScenario<W, const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
    options: AsyncUnionScenarioOptions<Spec, W, X, R, E>
  ): void;
  function dialectScenario<W, R, E extends WantBase<Awaited<R>> & ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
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
export function scenario<W, const R, const E extends ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
  options: AsyncUnionScenarioOptions<SpecId, W, X, R, E>
): void;
export function scenario<W, R, E extends WantBase<Awaited<R>> & ExactWantBase<Awaited<R>> & NoExtraKeys<Awaited<R>, E>, X = void>(
  options: ScenarioOptions<SpecId, W, X, Awaited<R>, E> | AsyncUnionScenarioOptions<SpecId, W, X, R, E>
): void {
  runScenario<SpecId, W, R, E, X>(options);
}

export { arb };
export type { Arbitrary } from "fast-check";
export type {
  Arb, AsyncUnionScenarioOptions, Evidence, Immutable, NoExtraKeys, NonEmptySpec, PropertyOptions, RuntimeBoundary, ScenarioOptions, SyncOnly, ValidSpec, ValidSpecArgs, WantBase,
};
