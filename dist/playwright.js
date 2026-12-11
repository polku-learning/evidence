import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { assertEvidenceEqual } from "./compare.js";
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
export const walk = (options) => {
    const title = validateHeader(options.spec, options.name, "walk");
    const pw = loadPlaywright();
    const dom = (target, messageOrOptions) => pw.expect(target, messageOrOptions);
    pw.test(title, async ({ page }, testInfo) => {
        if (options.timeout !== undefined)
            testInfo.setTimeout(options.timeout);
        const ctx = { dom, page, testInfo };
        if ("cases" in options && options.cases !== undefined) {
            if (options.cases.length === 0)
                throw new RangeError("walk() cases requires at least 1 item");
            for (const input of options.cases)
                assertEvidenceEqual(await options.run(ctx, input), options.want(input), input);
            return;
        }
        assertEvidenceEqual(await options.run(ctx, undefined), options.want(undefined));
    });
};
