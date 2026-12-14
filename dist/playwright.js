import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { prepareCase } from "./compare.js";
import { validateHeader } from "./types.js";
const PLAYWRIGHT_PEER_RANGE = ">=1.50.0 <2";
const localRequire = createRequire(import.meta.url);
let cachedPlaywright;
const loadPlaywright = () => {
    if (cachedPlaywright !== undefined)
        return cachedPlaywright;
    const cwdManifest = path.join(process.cwd(), "package.json");
    let resolved;
    let cause;
    if (existsSync(cwdManifest)) {
        try {
            resolved = createRequire(cwdManifest)("@playwright/test");
        }
        catch {
            // Fall through to package-local resolution.
        }
    }
    if (resolved === undefined) {
        try {
            resolved = localRequire("@playwright/test");
        }
        catch (err) {
            cause = err;
        }
    }
    if (resolved === undefined) {
        throw new Error(`walk() requires optional peer dependency "@playwright/test" (${PLAYWRIGHT_PEER_RANGE}). Install it with your package manager (e.g., npm install -D @playwright/test).`, { cause });
    }
    cachedPlaywright = resolved;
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
const runWalk = (options) => {
    const title = validateHeader(options.spec, options.name, "walk");
    const pw = loadPlaywright();
    function dom(target, messageOrOptions) {
        return pw.expect(target, messageOrOptions);
    }
    registerPlaywrightTest(pw, title, async ({ page }, testInfo) => {
        if (options.timeout !== undefined)
            testInfo.setTimeout(options.timeout);
        const ctx = { dom, page, testInfo };
        const run = async (input) => {
            const { sample, check } = prepareCase(input, options.want);
            check(await options.run(ctx, sample));
        };
        if ("cases" in options && options.cases !== undefined) {
            if (options.cases.length === 0)
                throw new RangeError("walk() cases requires at least 1 item");
            for (const input of options.cases)
                await run(input);
            return;
        }
        await run(undefined);
    });
};
export function createPlaywrightDialect() {
    return {
        walk: (options) => {
            runWalk(options);
        },
    };
}
export function walk(options) {
    runWalk(options);
}
