import * as fc from "fast-check";
import { afterAll, beforeAll, test } from "vitest";
import { arb } from "./arb.js";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.js";
import { prepareCase, stableKey } from "./compare.js";
import { validateHeader } from "./types.js";
const MIN_DISTINCT = 20;
const SCENARIO_RUNS = 20;
const TOP_UP_BUDGET = 200;
const isPromiseLike = (v) => (typeof v === "object" || typeof v === "function") && v !== null && "then" in v && typeof v.then === "function";
const fcParams = (numRuns, seed) => {
    const params = {};
    if (numRuns !== undefined)
        params.numRuns = numRuns;
    if (seed !== undefined)
        params.seed = seed;
    return params;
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
        addTest(title, () => { for (const input of cases)
            check(input); }, options.timeout);
        return;
    }
    const arbitrary = options.arb;
    if (!arbitrary)
        throw new TypeError("property() requires arb or cases");
    addTest(title, () => {
        const seen = new Set();
        fc.assert(fc.property(arbitrary, (input) => {
            const key = stableKey(input);
            check(input);
            seen.add(key);
        }), fcParams(undefined, options.seed));
        if (seen.size < MIN_DISTINCT) {
            const extra = fc.sample(arbitrary, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
            for (const input of extra) {
                const key = stableKey(input);
                if (seen.has(key))
                    continue;
                try {
                    check(input);
                    seen.add(key);
                }
                catch (err) {
                    if (fc.PreconditionFailure.isFailure(err))
                        continue;
                    throw err;
                }
                if (seen.size >= MIN_DISTINCT)
                    break;
            }
        }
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
    addTest(title, async () => {
        const world = await acquireBoundary(ctrl);
        const check = async (input) => {
            const { sample, check: compare } = prepareCase(input, options.want);
            compare(await options.run(world, sample));
        };
        if ("arb" in options && options.arb !== undefined) {
            const seen = new Set();
            await fc.assert(fc.asyncProperty(options.arb, async (input) => {
                const key = stableKey(input);
                await check(input);
                seen.add(key);
            }), fcParams(SCENARIO_RUNS, options.seed));
            if (seen.size < MIN_DISTINCT) {
                const extra = fc.sample(options.arb, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
                for (const input of extra) {
                    const key = stableKey(input);
                    if (seen.has(key))
                        continue;
                    try {
                        await check(input);
                        seen.add(key);
                    }
                    catch (err) {
                        if (fc.PreconditionFailure.isFailure(err))
                            continue;
                        throw err;
                    }
                    if (seen.size >= MIN_DISTINCT)
                        break;
                }
            }
            assertMinDistinct(seen.size, "scenario", options.name);
            return;
        }
        if ("cases" in options && options.cases !== undefined) {
            if (options.cases.length === 0)
                throw new RangeError("scenario() cases requires at least 1 item");
            for (const input of options.cases)
                await check(input);
            return;
        }
        await check(undefined);
    }, options.timeout);
};
export function createDialect() {
    return {
        arb,
        property: (options) => { runProperty(options); },
        scenario: (options) => { runScenario(options); },
    };
}
export function property(options) {
    runProperty(options);
}
export function scenario(options) {
    runScenario(options);
}
export { arb };
