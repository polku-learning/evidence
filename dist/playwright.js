import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { prepareCase } from "./compare.js";
import { validateHeader } from "./types.js";
const localRequire = createRequire(import.meta.url);
const playwrightByCwd = new Map();
const loadPlaywright = () => {
    const cwd = process.cwd();
    const cached = playwrightByCwd.get(cwd);
    if (cached !== undefined)
        return cached;
    const cwdManifest = path.join(cwd, "package.json");
    let resolved;
    if (existsSync(cwdManifest)) {
        try {
            resolved = createRequire(cwdManifest)("@playwright/test");
        }
        catch {
            resolved = localRequire("@playwright/test");
        }
    }
    else {
        resolved = localRequire("@playwright/test");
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
        original(target, opt ?? registerPlaywrightTest);
    };
    try {
        pw.test(title, fn);
    }
    finally {
        Error.captureStackTrace = original;
    }
}
export function walk(options) {
    const title = validateHeader(options.spec, options.name, "walk");
    const pw = loadPlaywright();
    const dom = (target, messageOrOptions) => pw.expect(target, messageOrOptions);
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
}
