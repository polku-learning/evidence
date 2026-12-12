import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import * as fc from "fast-check";
import { arb } from "./arb.js";
import { acquireBoundary, enterBoundary, getController, leaveBoundary } from "./boundary-store.js";
import { assertEvidenceEqual, stableKey } from "./compare.js";
import { validateHeader } from "./types.js";
const VITEST_PEER_RANGE = ">=4.0.0 <6";
const MIN_DISTINCT = 20;
const SCENARIO_RUNS = 20;
const TOP_UP_BUDGET = 200;
const localRequire = createRequire(import.meta.url);
let cachedVitest;
const resolveVitestEntry = (req) => {
    const pkgPath = req.resolve("vitest/package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    const rootExport = pkg.exports?.["."];
    let entry;
    if (typeof rootExport === "string") {
        entry = rootExport;
    }
    else if (rootExport !== undefined) {
        if (typeof rootExport.import === "string") {
            entry = rootExport.import;
        }
        else if (typeof rootExport.import?.default === "string") {
            entry = rootExport.import.default;
        }
        else if (typeof rootExport.default === "string") {
            entry = rootExport.default;
        }
    }
    return path.resolve(path.dirname(pkgPath), entry ?? pkg.module ?? "./dist/index.js");
};
const loadVitest = (caller) => {
    if (cachedVitest !== undefined)
        return cachedVitest;
    const cwdManifest = path.join(process.cwd(), "package.json");
    let resolved;
    let cause;
    if (existsSync(cwdManifest)) {
        try {
            const cwdRequire = createRequire(cwdManifest);
            resolved = cwdRequire(resolveVitestEntry(cwdRequire));
        }
        catch {
            // Fall through to package-local resolution.
        }
    }
    if (resolved === undefined) {
        try {
            resolved = localRequire(resolveVitestEntry(localRequire));
        }
        catch (err) {
            cause = err;
        }
    }
    if (resolved === undefined) {
        throw new Error(`${caller}() requires optional peer dependency "vitest" (${VITEST_PEER_RANGE}). Install it with your package manager (e.g., npm install -D vitest).`, { cause });
    }
    cachedVitest = resolved;
    return resolved;
};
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
const addTest = (testFn, title, fn, timeout) => {
    if (timeout !== undefined)
        testFn(title, fn, timeout);
    else
        testFn(title, fn);
};
const runProperty = (options) => {
    const title = validateHeader(options.spec, options.name, "property");
    const { test } = loadVitest("property");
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
        addTest(test, title, () => { for (const input of cases)
            check(input); }, options.timeout);
        return;
    }
    const arbitrary = options.arb;
    if (!arbitrary)
        throw new TypeError("property() requires arb or cases");
    addTest(test, title, () => {
        const seen = new Set();
        fc.assert(fc.property(arbitrary, (input) => {
            seen.add(stableKey(input));
            check(input);
        }), fcParams(undefined, options.seed));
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
    const { afterAll, beforeAll, test } = loadVitest("scenario");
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
    addTest(test, title, async () => {
        const world = await acquireBoundary(ctrl);
        if ("arb" in options && options.arb !== undefined) {
            const seen = new Set();
            const check = async (input) => {
                assertEvidenceEqual(await options.run(world, input), options.want(input), input);
            };
            await fc.assert(fc.asyncProperty(options.arb, async (input) => {
                seen.add(stableKey(input));
                await check(input);
            }), fcParams(SCENARIO_RUNS, options.seed));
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
