import { realpathSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertEvidenceEqual, assertSyncWantValue, prepareCase } from "./compare.js";
import { validateHeader } from "./types.js";
const CURRENT_FILE = fileURLToPath(import.meta.url);
const localRequire = createRequire(import.meta.url);
const playwrightByContext = new Map();
const WINDOWS_DRIVE_PATH_RE = /^[A-Za-z]:[\\/]/;
const WINDOWS_UNC_PATH_RE = /^\\\\[^\\]+[\\/][^\\]+/;
const PLAYWRIGHT_RUNNER_RE = /[\\/]node_modules[\\/](?:@playwright[\\/]test|playwright)[\\/]/;
const PLAYWRIGHT_PACKAGE_ROOT_RE = /^(.*[\\/]node_modules)[\\/](?:@playwright[\\/]test|playwright)[\\/]/;
const isWindowsPath = (value) => WINDOWS_DRIVE_PATH_RE.test(value) || WINDOWS_UNC_PATH_RE.test(value);
const getCallerDir = (callerFile) => isWindowsPath(callerFile) ? path.win32.dirname(callerFile) : path.dirname(callerFile);
const getPlaywrightPackageRoot = (fileName) => {
    const match = PLAYWRIGHT_PACKAGE_ROOT_RE.exec(fileName);
    const nodeModulesDir = match?.[1];
    if (nodeModulesDir === undefined)
        return undefined;
    const siblingPlaywrightDir = isWindowsPath(nodeModulesDir)
        ? path.win32.join(nodeModulesDir, "playwright")
        : path.join(nodeModulesDir, "playwright");
    try {
        return realpathSync(siblingPlaywrightDir);
    }
    catch {
        return siblingPlaywrightDir;
    }
};
const detectRunnerFromArgv = () => {
    const entry = process.argv[1];
    if (typeof entry !== "string" || entry.length === 0 || entry.includes("\0"))
        return undefined;
    const normalized = normalizeCallerFileName(entry) ?? path.resolve(entry);
    if (PLAYWRIGHT_RUNNER_RE.test(normalized)) {
        return normalized;
    }
    try {
        const resolved = realpathSync(normalized);
        if (PLAYWRIGHT_RUNNER_RE.test(resolved)) {
            return resolved;
        }
    }
    catch {
        // Entry script may be virtual or non-existent on disk.
    }
    return undefined;
};
const detectRunnerFromRequireCache = () => {
    const cache = localRequire.cache;
    if (typeof cache !== "object" || cache === null)
        return undefined;
    let runnerFile;
    let runnerRoot;
    for (const key of Object.keys(cache)) {
        const fileName = normalizeCallerFileName(key);
        if (fileName === undefined || !PLAYWRIGHT_RUNNER_RE.test(fileName))
            continue;
        const packageRoot = getPlaywrightPackageRoot(fileName);
        if (packageRoot === undefined)
            continue;
        if (runnerRoot === undefined) {
            runnerRoot = packageRoot;
            runnerFile = fileName;
        }
        else if (packageRoot !== runnerRoot) {
            return undefined;
        }
    }
    return runnerFile;
};
const detectProcessRunnerFile = () => detectRunnerFromArgv() ?? detectRunnerFromRequireCache();
const normalizeCallerFileName = (fileName) => {
    if (typeof fileName !== "string" || fileName.length === 0)
        return undefined;
    let candidate = fileName;
    if (candidate.startsWith("file://")) {
        try {
            candidate = fileURLToPath(candidate);
        }
        catch {
            return undefined;
        }
    }
    if (candidate.length === 0 || candidate.includes("\0"))
        return undefined;
    if (candidate.startsWith("node:") || candidate.startsWith("/@id/") || candidate.startsWith("/@vite/")) {
        return undefined;
    }
    if (candidate.startsWith("/") || isWindowsPath(candidate)) {
        return candidate;
    }
    return undefined;
};
const captureCallerContext = (caller, fallback = runWalk) => {
    const captureStackTrace = Error.captureStackTrace;
    if (typeof captureStackTrace !== "function") {
        return { callerFile: undefined, runnerFile: detectProcessRunnerFile(), runnerCandidates: [] };
    }
    const currentPrepare = Error.prepareStackTrace;
    const currentLimit = Error.stackTraceLimit;
    Error.prepareStackTrace = (_error, frames) => frames;
    const getFrames = (anchor, limit) => {
        Error.stackTraceLimit = limit;
        const tempObj = {};
        captureStackTrace(tempObj, anchor);
        return Array.isArray(tempObj.stack) ? tempObj.stack : [];
    };
    let explicitCallerFile;
    let firstUserFile;
    let entrySpecFile;
    let runnerFile;
    try {
        if (caller !== undefined) {
            const callerFrames = getFrames(caller, 1);
            if (callerFrames.length > 0) {
                explicitCallerFile = normalizeCallerFileName(callerFrames[0]?.getFileName());
            }
        }
        const fallbackFrames = getFrames(fallback, 30);
        let firstNonCurrentSeen = false;
        for (const frame of fallbackFrames) {
            const fileName = normalizeCallerFileName(frame.getFileName());
            if (fileName === CURRENT_FILE)
                continue;
            if (!firstNonCurrentSeen) {
                firstNonCurrentSeen = true;
                firstUserFile = fileName;
            }
            if (fileName === undefined)
                continue;
            if (PLAYWRIGHT_RUNNER_RE.test(fileName)) {
                runnerFile = fileName;
                break;
            }
            entrySpecFile = fileName;
        }
    }
    finally {
        Error.prepareStackTrace = currentPrepare;
        Error.stackTraceLimit = currentLimit;
    }
    if (runnerFile === undefined) {
        runnerFile = detectProcessRunnerFile();
    }
    const callerFile = explicitCallerFile ?? firstUserFile;
    const runnerCandidates = [];
    const pushUnique = (file) => {
        if (file !== undefined && !runnerCandidates.includes(file)) {
            runnerCandidates.push(file);
        }
    };
    if (runnerFile !== undefined)
        pushUnique(entrySpecFile);
    pushUnique(explicitCallerFile);
    pushUnique(callerFile);
    return { callerFile, runnerFile, runnerCandidates };
};
const isModuleNotFound = (err) => typeof err === "object" && err !== null && "code" in err && err.code === "MODULE_NOT_FOUND";
const loadPlaywright = (context) => {
    const cwd = process.cwd();
    const candidateDirs = [];
    const candidatesByDir = [];
    for (const file of context.runnerCandidates) {
        const dir = getCallerDir(file);
        if (!candidateDirs.includes(dir)) {
            candidateDirs.push(dir);
            candidatesByDir.push(file);
        }
    }
    const cacheKey = `${context.runnerFile ?? ""}\0${candidateDirs.join("\0")}\0${cwd}`;
    const cached = playwrightByContext.get(cacheKey);
    if (cached !== undefined)
        return cached;
    // Keep the consumer peer-resolution contract, but load the observed runner's own public
    // playwright/test entry (the @playwright/test re-export), never an unrelated caller's copy.
    const loadResolved = (fallbackRequire, resolvedPath) => {
        const resolved = (context.runnerFile !== undefined
            ? createRequire(context.runnerFile)("playwright/test")
            : fallbackRequire(resolvedPath));
        playwrightByContext.set(cacheKey, resolved);
        return resolved;
    };
    for (const candidateFile of candidatesByDir) {
        const candidateRequire = createRequire(candidateFile);
        let candidateResolvedPath;
        try {
            candidateResolvedPath = candidateRequire.resolve("@playwright/test");
        }
        catch (err) {
            if (!isModuleNotFound(err))
                throw err;
        }
        if (candidateResolvedPath !== undefined) {
            return loadResolved(candidateRequire, candidateResolvedPath);
        }
    }
    if (!candidateDirs.includes(cwd)) {
        const cwdRequire = createRequire(path.join(cwd, "package.json"));
        let cwdResolvedPath;
        try {
            cwdResolvedPath = cwdRequire.resolve("@playwright/test");
        }
        catch (err) {
            if (!isModuleNotFound(err))
                throw err;
        }
        if (cwdResolvedPath !== undefined) {
            return loadResolved(cwdRequire, cwdResolvedPath);
        }
    }
    let localResolvedPath;
    try {
        localResolvedPath = localRequire.resolve("@playwright/test");
    }
    catch (err) {
        if (isModuleNotFound(err)) {
            const searched = context.callerFile !== undefined
                ? `calling spec file (${context.callerFile}), current working directory (${cwd}), or @polku/evidence install path`
                : `current working directory (${cwd}) or @polku/evidence install path`;
            throw new Error(`Failed to resolve "@playwright/test" from the ${searched}. Install "@playwright/test" to use walk().`, { cause: err });
        }
        throw err;
    }
    return loadResolved(localRequire, localResolvedPath);
};
const WALK_TEST_INFO_PROPS = [
    "annotations",
    "attachments",
    "column",
    "config",
    "file",
    "line",
    "outputDir",
    "parallelIndex",
    "project",
    "repeatEachIndex",
    "retry",
    "snapshotDir",
    "tags",
    "testId",
    "timeout",
    "title",
    "titlePath",
    "workerIndex",
];
const createWalkTestInfo = (testInfo) => {
    const view = {
        attach: (...args) => Reflect.apply(testInfo.attach, testInfo, args),
        outputPath: (...args) => Reflect.apply(testInfo.outputPath, testInfo, args),
        snapshotPath: (...args) => Reflect.apply(testInfo.snapshotPath, testInfo, args),
    };
    for (const prop of WALK_TEST_INFO_PROPS) {
        Object.defineProperty(view, prop, {
            configurable: false,
            enumerable: true,
            get: () => testInfo[prop],
        });
    }
    return Object.freeze(view);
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
    const callerContext = captureCallerContext(options.caller ?? defaultCaller, runWalk);
    const pw = loadPlaywright(callerContext);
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
                const ctx = { dom, page, testInfo: createWalkTestInfo(testInfo) };
                const { sample, check } = prepareCase(input, want, "cases");
                check(await run(ctx, sample));
            }, options.timeout, options.caller ?? defaultCaller, runWalk);
        }
        return;
    }
    registerPlaywrightTest(pw, title, async ({ page }, testInfo) => {
        const ctx = { dom, page, testInfo: createWalkTestInfo(testInfo) };
        const expected = assertSyncWantValue(options.want());
        assertEvidenceEqual(await options.run(ctx), expected);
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
