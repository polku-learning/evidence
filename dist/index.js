import * as fc from "fast-check";
import { afterAll, beforeAll, test } from "vitest";
import { arb } from "./arb.js";
import { acquireBoundary, enterBoundary, getBoundarySignal, getController, leaveBoundary } from "./boundary-store.js";
import { assertEvidenceEqual, prepareCase, stableKey } from "./compare.js";
import { validateHeader } from "./types.js";
const MIN_DISTINCT = 20;
const SCENARIO_RUNS = 20;
const TOP_UP_BUDGET = 200;
const isPromiseLike = (v) => (typeof v === "object" || typeof v === "function") && v !== null && "then" in v && typeof v.then === "function";
const interruptOnSignal = (signal) => () => {
    let abortPromise;
    let onAbort;
    const getAbortPromise = () => {
        if (!abortPromise) {
            abortPromise = new Promise((resolve) => {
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
            if (signal.aborted)
                return new fc.PreconditionFailure(true);
            const runOut = nestedRun(value);
            if (!isPromiseLike(runOut))
                return runOut;
            return Promise.race([runOut, getAbortPromise()]);
        },
    };
};
const fcParams = (numRuns, seed, timeout, signal) => {
    const params = {};
    if (numRuns !== undefined)
        params.numRuns = numRuns;
    if (seed !== undefined)
        params.seed = seed;
    const plugins = [];
    if (timeout !== undefined)
        plugins.push(fc.interruptAfterTimeLimit(timeout, { failOnInterrupt: true }));
    if (signal !== undefined)
        plugins.push(interruptOnSignal(signal));
    if (plugins.length > 0)
        params.plugins = plugins;
    return params;
};
const throwIfCancelled = (signal, deadline, timeoutMs) => {
    signal.throwIfAborted();
    if (deadline !== undefined && performance.now() >= deadline) {
        throw new Error(`Test timed out after ${timeoutMs}ms`);
    }
};
const assertMinDistinct = (distinctCount, kind, name) => {
    if (distinctCount < MIN_DISTINCT) {
        throw new RangeError(`${kind} "${name}" observed only ${distinctCount} distinct arb inputs (minimum ${MIN_DISTINCT}); widen the arbitrary or use cases for small finite sets.`);
    }
};
const addTest = (title, fn, timeout) => {
    if (timeout !== undefined)
        test(title, fn, timeout);
    else
        test(title, fn);
};
const runProperty = (options) => {
    const title = validateHeader(options.spec, options.name, "property");
    const check = (input) => {
        const { sample, check: compare } = prepareCase(input, options.want);
        const actual = options.run(sample);
        if (isPromiseLike(actual))
            throw new TypeError("property() must be synchronous");
        compare(actual);
    };
    if ("cases" in options && options.cases !== undefined) {
        if (options.cases.length < 2)
            throw new RangeError("property() cases requires at least 2 items");
        const cases = options.cases;
        addTest(title, (ctx) => {
            const deadline = options.timeout !== undefined ? performance.now() + options.timeout : undefined;
            for (const input of cases) {
                throwIfCancelled(ctx.signal, deadline, options.timeout);
                check(input);
            }
        }, options.timeout);
        return;
    }
    const arbitrary = options.arb;
    if (!arbitrary)
        throw new TypeError("property() requires arb or cases");
    addTest(title, (ctx) => {
        const deadline = options.timeout !== undefined ? performance.now() + options.timeout : undefined;
        const seen = new Set();
        fc.assert(fc.property(arbitrary, (input) => {
            if (ctx.signal.aborted || (deadline !== undefined && performance.now() >= deadline)) {
                throw new fc.PreconditionFailure(true);
            }
            seen.add(stableKey(input));
            check(input);
        }), fcParams(undefined, options.seed, options.timeout, ctx.signal));
        throwIfCancelled(ctx.signal, deadline, options.timeout);
        if (seen.size < MIN_DISTINCT) {
            const extra = fc.sample(arbitrary, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
            for (const input of extra) {
                throwIfCancelled(ctx.signal, deadline, options.timeout);
                const key = stableKey(input);
                if (seen.has(key))
                    continue;
                seen.add(key);
                check(input);
                if (seen.size >= MIN_DISTINCT)
                    break;
            }
        }
        throwIfCancelled(ctx.signal, deadline, options.timeout);
        assertMinDistinct(seen.size, "property", options.name);
    }, options.timeout);
};
const runScenario = (options) => {
    const title = validateHeader(options.spec, options.name, "scenario");
    const ctrl = getController(options.boundary, options.name);
    let entered = false;
    const openHook = async () => {
        entered = true;
        try {
            await enterBoundary(ctrl);
        }
        catch (error) {
            entered = false;
            throw error;
        }
    };
    const closeHook = async () => {
        if (!entered)
            return;
        entered = false;
        await leaveBoundary(ctrl);
    };
    if (options.timeout !== undefined) {
        beforeAll(openHook, options.timeout);
        afterAll(closeHook, options.timeout);
    }
    else {
        beforeAll(openHook);
        afterAll(closeHook);
    }
    addTest(title, async (ctx) => {
        const boundarySignal = getBoundarySignal(ctrl);
        const signal = AbortSignal.any([ctx.signal, boundarySignal]);
        const deadline = options.timeout !== undefined ? performance.now() + options.timeout : undefined;
        const world = await acquireBoundary(ctrl);
        throwIfCancelled(signal, deadline, options.timeout);
        if ("arb" in options && options.arb !== undefined) {
            const check = async (input) => {
                const { sample, check: compare } = prepareCase(input, options.want);
                compare(await options.run(world, sample));
            };
            const seen = new Set();
            await fc.assert(fc.asyncProperty(options.arb, async (input) => {
                if (signal.aborted || (deadline !== undefined && performance.now() >= deadline)) {
                    throw new fc.PreconditionFailure(true);
                }
                seen.add(stableKey(input));
                await check(input);
            }), fcParams(SCENARIO_RUNS, options.seed, options.timeout, signal));
            throwIfCancelled(signal, deadline, options.timeout);
            if (seen.size < MIN_DISTINCT) {
                const extra = fc.sample(options.arb, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
                for (const input of extra) {
                    throwIfCancelled(signal, deadline, options.timeout);
                    const key = stableKey(input);
                    if (seen.has(key))
                        continue;
                    seen.add(key);
                    await check(input);
                    if (seen.size >= MIN_DISTINCT)
                        break;
                }
            }
            throwIfCancelled(signal, deadline, options.timeout);
            assertMinDistinct(seen.size, "scenario", options.name);
            return;
        }
        if ("cases" in options && options.cases !== undefined) {
            if (options.cases.length === 0)
                throw new RangeError("scenario() cases requires at least 1 item");
            for (const input of options.cases) {
                throwIfCancelled(signal, deadline, options.timeout);
                const { sample, check: compare } = prepareCase(input, options.want);
                compare(await options.run(world, sample));
            }
            return;
        }
        throwIfCancelled(signal, deadline, options.timeout);
        assertEvidenceEqual(await options.run(world), options.want());
    }, options.timeout);
};
export function createDialect() {
    function dialectScenario(options) {
        runScenario(options);
    }
    return {
        arb,
        property: (options) => { runProperty(options); },
        scenario: dialectScenario,
    };
}
export function property(options) {
    runProperty(options);
}
export function scenario(options) {
    runScenario(options);
}
export { arb };
