import * as fc from "fast-check";
import { afterAll, beforeAll, test } from "vitest";
import { arb } from "./arb.js";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.js";
import { SyncOnlyError, assertEvidenceEqual, isPromiseLike, prepareCase, stableKey, suppressRejection } from "./compare.js";
import { validateHeader } from "./types.js";
const MIN_DISTINCT = 20;
const SCENARIO_RUNS = 20;
const TOP_UP_BUDGET = 200;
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
        if (isPromiseLike(actual)) {
            suppressRejection(actual);
            throw new SyncOnlyError("property() must be synchronous");
        }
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
        let fatalError;
        fc.assert(fc.property(arbitrary, (input) => {
            if (fatalError !== undefined)
                return;
            seen.add(stableKey(input));
            try {
                check(input);
            }
            catch (error) {
                if (error instanceof SyncOnlyError) {
                    fatalError = error;
                    return;
                }
                throw error;
            }
        }), fcParams(undefined, options.seed));
        if (fatalError !== undefined)
            throw fatalError;
        if (seen.size < MIN_DISTINCT) {
            const extra = fc.sample(arbitrary, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
            for (const input of extra) {
                const key = stableKey(input);
                if (seen.has(key))
                    continue;
                seen.add(key);
                check(input);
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
        if ("arb" in options && options.arb !== undefined) {
            const check = async (input) => {
                const { sample, check: compare } = prepareCase(input, options.want);
                compare(await options.run(world, sample));
            };
            const seen = new Set();
            let fatalError;
            await fc.assert(fc.asyncProperty(options.arb, async (input) => {
                if (fatalError !== undefined)
                    return;
                seen.add(stableKey(input));
                try {
                    await check(input);
                }
                catch (error) {
                    if (error instanceof SyncOnlyError) {
                        fatalError = error;
                        return;
                    }
                    throw error;
                }
            }), fcParams(SCENARIO_RUNS, options.seed));
            if (fatalError !== undefined)
                throw fatalError;
            if (seen.size < MIN_DISTINCT) {
                const extra = fc.sample(options.arb, { numRuns: TOP_UP_BUDGET, ...(options.seed !== undefined ? { seed: options.seed + 1 } : {}) });
                for (const input of extra) {
                    const key = stableKey(input);
                    if (seen.has(key))
                        continue;
                    seen.add(key);
                    await check(input);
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
            for (const input of options.cases) {
                const { sample, check: compare } = prepareCase(input, options.want);
                compare(await options.run(world, sample));
            }
            return;
        }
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
