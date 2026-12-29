import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { prepareCase } from "./compare.js";
import { validateHeader } from "./types.js";
const localRequire = createRequire(import.meta.url);
const loadPlaywright = () => {
    const cwdManifest = path.join(process.cwd(), "package.json");
    if (existsSync(cwdManifest)) {
        try {
            return createRequire(cwdManifest)("@playwright/test");
        }
        catch {
            return localRequire("@playwright/test");
        }
    }
    return localRequire("@playwright/test");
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
    const cases = "cases" in options && options.cases !== undefined ? options.cases : undefined;
    if (cases !== undefined && cases.length === 0) {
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
    const createRunner = (input) => async ({ page }, testInfo) => {
        if (options.timeout !== undefined)
            testInfo.setTimeout(options.timeout);
        const ctx = { dom, page, testInfo };
        const { sample, check } = prepareCase(input, options.want);
        check(await options.run(ctx, sample));
    };
    if (cases !== undefined) {
        for (const [index, input] of cases.entries()) {
            registerPlaywrightTest(pw, `${title} [case ${index + 1}]`, createRunner(input));
        }
        return;
    }
    registerPlaywrightTest(pw, title, createRunner(undefined));
}
