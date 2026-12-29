import { createRequire } from "node:module";
import path from "node:path";
import { assertEvidenceEqual, prepareCase } from "./compare.js";
import { validateHeader } from "./types.js";
const localRequire = createRequire(import.meta.url);
const playwrightByCwd = new Map();
const isModuleNotFound = (err) => typeof err === "object" && err !== null && "code" in err && err.code === "MODULE_NOT_FOUND";
const loadPlaywright = () => {
    const cwd = process.cwd();
    const cached = playwrightByCwd.get(cwd);
    if (cached !== undefined)
        return cached;
    const cwdRequire = createRequire(path.join(cwd, "package.json"));
    let resolvedPath;
    try {
        resolvedPath = cwdRequire.resolve("@playwright/test");
    }
    catch (err) {
        if (!isModuleNotFound(err))
            throw err;
    }
    let resolved;
    if (resolvedPath !== undefined) {
        resolved = cwdRequire(resolvedPath);
    }
    else {
        let localResolved;
        try {
            localResolved = localRequire.resolve("@playwright/test");
        }
        catch (err) {
            if (isModuleNotFound(err)) {
                throw new Error('Failed to resolve "@playwright/test" from the current working directory or @polku/evidence install path. Install "@playwright/test" to use walk().', { cause: err });
            }
            throw err;
        }
        resolved = localRequire(localResolved);
    }
    playwrightByCwd.set(cwd, resolved);
    return resolved;
};
function registerPlaywrightTest(pw, title, fn, timeout, caller, fallback = registerPlaywrightTest) {
    const register = () => {
        if (timeout !== undefined) {
            pw.test.describe(() => {
                pw.test.setTimeout(timeout);
                pw.test(title, fn);
            });
            return;
        }
        pw.test(title, fn);
    };
    const original = Error.captureStackTrace;
    if (typeof original !== "function") {
        register();
        return;
    }
    Error.captureStackTrace = (target, opt) => {
        if (opt !== undefined) {
            original(target, opt);
            return;
        }
        if (caller !== undefined) {
            const currentPrepare = Error.prepareStackTrace;
            const currentLimit = Error.stackTraceLimit;
            let callerFrame;
            Error.prepareStackTrace = (_error, frames) => frames;
            Error.stackTraceLimit = 1;
            try {
                const tempObj = {};
                original(tempObj, caller);
                const frames = tempObj.stack;
                if (Array.isArray(frames) && frames.length > 0) {
                    callerFrame = frames[0];
                }
            }
            finally {
                Error.prepareStackTrace = currentPrepare;
                Error.stackTraceLimit = currentLimit;
            }
            if (callerFrame !== undefined && typeof currentPrepare === "function") {
                target.stack = currentPrepare(target, [callerFrame, callerFrame]);
                return;
            }
        }
        original(target, fallback);
    };
    try {
        register();
    }
    finally {
        Error.captureStackTrace = original;
    }
}
function runWalk(options, defaultCaller) {
    const title = validateHeader(options.spec, options.name, "walk");
    if ("cases" in options && options.cases !== undefined && options.cases.length === 0) {
        throw new RangeError("walk() cases requires at least 1 item");
    }
    const pw = loadPlaywright();
    const dom = (target, messageOrOptions) => {
        if (messageOrOptions === undefined)
            return pw.expect(target);
        if (typeof messageOrOptions === "string")
            return pw.expect(target, messageOrOptions);
        if (messageOrOptions.message === undefined)
            return pw.expect(target);
        return pw.expect(target, { message: messageOrOptions.message });
    };
    if ("cases" in options && options.cases !== undefined) {
        const run = options.run;
        const want = options.want;
        let index = 0;
        for (const input of options.cases) {
            index += 1;
            registerPlaywrightTest(pw, `${title} [case ${index}]`, async ({ page }, testInfo) => {
                const ctx = { dom, page, testInfo };
                const { sample, check } = prepareCase(input, want);
                check(await run(ctx, sample));
            }, options.timeout, options.caller ?? defaultCaller, runWalk);
        }
        return;
    }
    registerPlaywrightTest(pw, title, async ({ page }, testInfo) => {
        const ctx = { dom, page, testInfo };
        assertEvidenceEqual(await options.run(ctx), options.want());
    }, options.timeout, options.caller ?? defaultCaller, runWalk);
}
export function createPlaywrightDialect(..._guard) {
    function dialectWalk(options) {
        runWalk(options, dialectWalk);
    }
    return {
        walk: dialectWalk,
    };
}
export function walk(options) {
    runWalk(options);
}
