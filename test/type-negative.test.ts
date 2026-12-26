import { spawnSync } from "node:child_process";
import path from "node:path";

import { property } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");

const runTsc = (fixture: string): { readonly code: number; readonly lines: readonly string[] } => {
  const file = path.join(ROOT, "test/fixtures/negative", fixture);
  const res = spawnSync(
    TSC,
    [
      "--ignoreConfig",
      "--noEmit",
      "--pretty",
      "false",
      "--strict",
      "--exactOptionalPropertyTypes",
      "--noUncheckedIndexedAccess",
      "--noImplicitReturns",
      "--allowImportingTsExtensions",
      "--target",
      "es2023",
      "--lib",
      "es2023,dom",
      "--types",
      "node",
      "--module",
      "es2022",
      "--moduleResolution",
      "bundler",
      "--skipLibCheck",
      file,
    ],
    { cwd: ROOT, encoding: "utf8" }
  );
  const raw = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
  return {
    code: res.status ?? -1,
    lines: raw.length > 0 ? raw.split("\n") : [],
  };
};

interface NegativeCase {
  readonly expectedCode: string;
  readonly fixture: string;
}

const NEGATIVE_CASES: readonly [NegativeCase, NegativeCase, ...NegativeCase[]] = [
  { expectedCode: "TS2322", fixture: "bare-return.ts" },
  { expectedCode: "TS7030", fixture: "missing-else.ts" },
  { expectedCode: "TS2741", fixture: "missing-field-direct.ts" },
  { expectedCode: "TS2322", fixture: "missing-field-early-return.ts" },
  { expectedCode: "TS2322", fixture: "type-mismatch.ts" },
  { expectedCode: "TS2322", fixture: "boolean-evidence.ts" },
  { expectedCode: "TS2322", fixture: "empty-object.ts" },
  { expectedCode: "TS2322", fixture: "empty-array.ts" },
  { expectedCode: "TS2322", fixture: "early-return-empty-object.ts" },
  { expectedCode: "TS2322", fixture: "async-property.ts" },
  { expectedCode: "TS2769", fixture: "async-want.ts" },
  { expectedCode: "TS2322", fixture: "unknown-return.ts" },
  { expectedCode: "TS2769", fixture: "promise-unknown.ts" },
  { expectedCode: "TS2769", fixture: "promise-any.ts" },
  { expectedCode: "TS2769", fixture: "promise-void.ts" },
  { expectedCode: "TS2769", fixture: "promise-boolean.ts" },
  { expectedCode: "TS2769", fixture: "promise-empty-object.ts" },
  { expectedCode: "TS2769", fixture: "promise-union-boolean.ts" },
  { expectedCode: "TS2769", fixture: "mixed-false-promise.ts" },
  { expectedCode: "TS2769", fixture: "async-unknown-tag-scenario.ts" },
  { expectedCode: "TS2769", fixture: "async-multi-branch-unknown-tag-scenario.ts" },
  { expectedCode: "TS2769", fixture: "async-unknown-tag-walk.ts" },
  { expectedCode: "TS2769", fixture: "async-multi-branch-unknown-tag-walk.ts" },
  { expectedCode: "TS2322", fixture: "function-evidence.ts" },
  { expectedCode: "TS2322", fixture: "single-case-property.ts" },
  { expectedCode: "TS2345", fixture: "dom-non-locator.ts" },
  { expectedCode: "TS2820", fixture: "unknown-spec-id.ts" },
  { expectedCode: "TS2322", fixture: "unknown-tag.ts" },
  { expectedCode: "TS2322", fixture: "spec-registry-dist.ts" },
  { expectedCode: "TS2353", fixture: "num-runs-property.ts" },
  { expectedCode: "TS2769", fixture: "num-runs-scenario.ts" },
  { expectedCode: "TS2769", fixture: "walk-unknown-spec-id.ts" },
];

property({
  cases: NEGATIVE_CASES,
  name: "rejects all adversarial negative fixtures with expected tsc error codes",
  run: (entry) => {
    const result = runTsc(entry.fixture);
    const srcErrors = result.lines.filter(
      (line) => line.startsWith("src/") || line.startsWith("dist/")
    );
    const fixtureLine = result.lines.find(
      (line) =>
        line.includes(`test/fixtures/negative/${entry.fixture}`) &&
        line.includes(entry.expectedCode)
    );
    return {
      exitZero: result.code === 0,
      fixture: entry.fixture,
      matchedCode: fixtureLine ? entry.expectedCode : result.lines.join("\n"),
      srcErrorCount: srcErrors.length,
    };
  },
  spec: ["evidence.types.negative"],
  timeout: 30_000,
  want: (entry) => ({
    exitZero: false,
    fixture: entry.fixture,
    matchedCode: entry.expectedCode,
    srcErrorCount: 0,
  }),
});
