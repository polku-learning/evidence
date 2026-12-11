import * as fc from "fast-check";
import { afterAll, beforeAll, test } from "vitest";
import { arb } from "./arb.js";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.js";
import { assertEvidenceEqual } from "./compare.js";
import { validateHeader } from "./types.js";
const isPromiseLike = (v) => (typeof v === "object" || typeof v === "function") && v !== null && "then" in v && typeof v.then === "function";
const fcParams = (numRuns, seed) => {
    const params = {};
    if (numRuns !== undefined)
        params.numRuns = numRuns;
    if (seed !== undefined)
        params.seed = seed;
    return params;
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
        const actual = options.run(input);
        if (isPromiseLike(actual))
            throw new TypeError("property() must be synchronous");
        assertEvidenceEqual(actual, options.want(input), input);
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
    addTest(title, () => { fc.assert(fc.property(arbitrary, check), fcParams(options.numRuns, options.seed)); }, options.timeout);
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
            await fc.assert(fc.asyncProperty(options.arb, async (input) => {
                assertEvidenceEqual(await options.run(world, input), options.want(input), input);
            }), fcParams(options.numRuns, options.seed));
            return;
        }
        if ("cases" in options && options.cases !== undefined) {
            if (options.cases.length === 0)
                throw new RangeError("scenario() cases requires at least 1 item");
            for (const input of options.cases)
                assertEvidenceEqual(await options.run(world, input), options.want(input), input);
            return;
        }
        assertEvidenceEqual(await options.run(world, undefined), options.want(undefined));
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
