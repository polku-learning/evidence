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
function registerPlaywrightTest(pw, title, fn) {
    const original = Error.captureStackTrace;
    if (typeof original !== "function") {
        pw.test(title, fn);
        return;
    }
    Error.captureStackTrace = (target, opt) => {
        original(target, opt ?? runWalk);
    };
    try {
        pw.test(title, fn);
    }
    finally {
        Error.captureStackTrace = original;
    }
}
function runWalk(options) {
    const title = validateHeader(options.spec, options.name, "walk");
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
    registerPlaywrightTest(pw, title, async ({ page }, testInfo) => {
        if (options.timeout !== undefined)
            testInfo.setTimeout(options.timeout);
        const ctx = { dom, page, testInfo };
        if ("cases" in options && options.cases !== undefined) {
            if (options.cases.length === 0)
                throw new RangeError("walk() cases requires at least 1 item");
            for (const input of options.cases) {
                const { sample, check } = prepareCase(input, options.want);
                check(await options.run(ctx, sample));
            }
            return;
        }
        assertEvidenceEqual(await options.run(ctx), options.want());
    });
}
export function createPlaywrightDialect(..._guard) {
    function dialectWalk(options) {
        runWalk(options);
    }
    return {
        walk: dialectWalk,
    };
}
export function walk(options) {
    runWalk(options);
}
