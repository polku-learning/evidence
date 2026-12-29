import { inspect, isDeepStrictEqual } from "node:util";
const MISSING_RUN_EVIDENCE = "run did not return evidence. Return a concrete value on every path; on early failure, return the failure object itself.";
const MISSING_WANT_EVIDENCE = "want did not return evidence. Return a concrete expected value on every path.";
const isPlainObject = (v) => {
    if (typeof v !== "object" || v === null)
        return false;
    const p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
};
export const assertValidEvidence = (v, phase) => {
    const msg = phase === "run" ? MISSING_RUN_EVIDENCE : MISSING_WANT_EVIDENCE;
    if (v === undefined ||
        v === null ||
        typeof v === "boolean" ||
        typeof v === "symbol" ||
        typeof v === "function" ||
        (Array.isArray(v) && v.length === 0) ||
        (isPlainObject(v) && Object.keys(v).length === 0)) {
        throw new Error(msg);
    }
};
const show = (v) => inspect(v, { compact: false, depth: null, sorted: true });
const inline = (v) => inspect(v, { compact: true, depth: 3, sorted: true });
export const stableKey = (v) => inspect(v, { compact: true, depth: null, maxArrayLength: Infinity, maxStringLength: Infinity, sorted: true });
const enterPair = (seen, actual, expected) => {
    let expectedSet = seen.get(actual);
    if (expectedSet?.has(expected))
        return undefined;
    if (!expectedSet) {
        expectedSet = new WeakSet();
        seen.set(actual, expectedSet);
    }
    expectedSet.add(expected);
    return expectedSet;
};
const collectDiffs = (actual, expected, path, out, seen = new WeakMap()) => {
    if (isDeepStrictEqual(actual, expected))
        return;
    if (Array.isArray(actual) && Array.isArray(expected)) {
        const active = enterPair(seen, actual, expected);
        if (!active) {
            out.push(`  ${path}: [Circular]`);
            return;
        }
        try {
            const n = Math.max(actual.length, expected.length);
            for (let i = 0; i < n; i += 1) {
                if (i >= actual.length)
                    out.push(`  ${path}[${i}]: missing (expected ${inline(expected[i])})`);
                else if (i >= expected.length)
                    out.push(`  ${path}[${i}]: extra ${inline(actual[i])}`);
                else
                    collectDiffs(actual[i], expected[i], `${path}[${i}]`, out, seen);
            }
        }
        finally {
            active.delete(expected);
        }
        return;
    }
    if (isPlainObject(actual) && isPlainObject(expected)) {
        const active = enterPair(seen, actual, expected);
        if (!active) {
            out.push(`  ${path}: [Circular]`);
            return;
        }
        try {
            for (const k of [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort()) {
                const next = path === "$" ? `.${k}` : `${path}.${k}`;
                if (!Object.hasOwn(actual, k))
                    out.push(`  ${next}: missing (expected ${inline(expected[k])})`);
                else if (!Object.hasOwn(expected, k))
                    out.push(`  ${next}: extra ${inline(actual[k])}`);
                else
                    collectDiffs(actual[k], expected[k], next, out, seen);
            }
        }
        finally {
            active.delete(expected);
        }
        return;
    }
    out.push(`  ${path}: expected ${inline(expected)}, received ${inline(actual)}`);
};
export const assertEvidenceEqual = (actual, expected, input) => {
    assertValidEvidence(actual, "run");
    assertValidEvidence(expected, "want");
    if (isDeepStrictEqual(actual, expected))
        return;
    const diffs = [];
    collectDiffs(actual, expected, "$", diffs);
    if (diffs.length === 0) {
        diffs.push(`  $: expected ${inline(expected)}, received ${inline(actual)}`);
    }
    const lines = ["Evidence mismatch:"];
    if (input !== undefined)
        lines.push(`Input: ${inline(input)}`);
    lines.push("Diff:", ...diffs, "Expected:", show(expected), "Received:", show(actual));
    const err = new Error(lines.join("\n"));
    err.actual = actual;
    err.expected = expected;
    err.showDiff = true;
    throw err;
};
export const prepareCase = (input, want) => {
    const sample = structuredClone(input);
    const expectedInput = structuredClone(sample);
    return {
        sample,
        check: (actual) => assertEvidenceEqual(actual, want(expectedInput), input),
    };
};
