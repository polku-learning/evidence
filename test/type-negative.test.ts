import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { property } from "../src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");
const FIXTURE_DIR = path.join(ROOT, "test/fixtures/negative");
const AUGMENTATION_PATTERN = /\bdeclare\s+(?:module|global)\b/;

interface TscResult {
  readonly code: number;
  readonly lines: readonly string[];
}

const runTsc = (fixtures: readonly string[]): TscResult => {
  const files = fixtures.map((fixture) => path.join(FIXTURE_DIR, fixture));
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
      ...files,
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
  readonly isolated?: boolean;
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
  { expectedCode: "TS2339", fixture: "dom-sync-matcher-locator.ts" },
  { expectedCode: "TS2339", fixture: "dom-sync-matcher-not.ts" },
  { expectedCode: "TS2339", fixture: "dom-sync-matcher-page.ts" },
  { expectedCode: "TS2820", fixture: "unknown-spec-id.ts" },
  { expectedCode: "TS2322", fixture: "unknown-tag.ts" },
  { expectedCode: "TS2322", fixture: "spec-registry-dist.ts", isolated: true },
  { expectedCode: "TS2353", fixture: "num-runs-property.ts" },
  { expectedCode: "TS2769", fixture: "num-runs-scenario.ts" },
  { expectedCode: "TS2769", fixture: "walk-unknown-spec-id.ts", isolated: true },
  { expectedCode: "TS2554", fixture: "dialect-empty-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-never-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-union-empty-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-whitespace-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-any-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-unicode-nbsp-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-unicode-bom-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-unicode-em-space-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-leading-space-template-spec.ts" },
  { expectedCode: "TS2554", fixture: "dialect-trailing-space-template-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-empty-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-never-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-any-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-unicode-nbsp-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-unicode-bom-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-unicode-em-space-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-leading-space-template-spec.ts" },
  { expectedCode: "TS2554", fixture: "playwright-dialect-trailing-space-template-spec.ts" },
  { expectedCode: "TS2769", fixture: "playwright-dialect-unknown-spec-id.ts" },
  { expectedCode: "TS2322", fixture: "symbol-only-object.ts" },
  { expectedCode: "TS2322", fixture: "custom-thenable.ts" },
  { expectedCode: "TS2322", fixture: "then-object.ts" },
  { expectedCode: "TS2322", fixture: "then-empty-object.ts" },
  { expectedCode: "TS2322", fixture: "then-optional-object.ts" },
  { expectedCode: "TS2322", fixture: "then-object-or-string.ts" },
  { expectedCode: "TS2322", fixture: "never-return.ts" },
  { expectedCode: "TS2322", fixture: "never-want.ts" },
  { expectedCode: "TS2769", fixture: "promise-never.ts" },
  { expectedCode: "TS2769", fixture: "walk-promise-never.ts" },
  { expectedCode: "TS2322", fixture: "array-evidence.ts" },
  { expectedCode: "TS2322", fixture: "readonly-array-evidence.ts" },
  { expectedCode: "TS2322", fixture: "optional-tuple-evidence.ts" },
  { expectedCode: "TS2322", fixture: "nominal-private-only.ts" },
  { expectedCode: "TS2322", fixture: "nominal-protected-only.ts" },
  { expectedCode: "TS2741", fixture: "nominal-hash-private.ts" },
  { expectedCode: "TS2741", fixture: "nominal-mixed-class.ts" },
  { expectedCode: "TS2741", fixture: "nominal-nested-class.ts" },
  { expectedCode: "TS2769", fixture: "nominal-scenario.ts" },
  { expectedCode: "TS2769", fixture: "nominal-walk.ts" },
  { expectedCode: "TS2741", fixture: "nominal-dialect.ts" },
  { expectedCode: "TS2339", fixture: "immutable-map-set.ts" },
  { expectedCode: "TS2339", fixture: "immutable-map-delete.ts" },
  { expectedCode: "TS2339", fixture: "immutable-map-clear.ts" },
  { expectedCode: "TS2540", fixture: "immutable-map-nested-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-set-add.ts" },
  { expectedCode: "TS2339", fixture: "immutable-set-delete.ts" },
  { expectedCode: "TS2339", fixture: "immutable-set-clear.ts" },
  { expectedCode: "TS2540", fixture: "immutable-set-nested-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-urlsearchparams-set.ts" },
  { expectedCode: "TS2339", fixture: "immutable-urlsearchparams-append.ts" },
  { expectedCode: "TS2339", fixture: "immutable-urlsearchparams-delete.ts" },
  { expectedCode: "TS2339", fixture: "immutable-urlsearchparams-sort.ts" },
  { expectedCode: "TS2540", fixture: "immutable-url-pathname-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-url-searchparams-set.ts" },
  { expectedCode: "TS2551", fixture: "immutable-date-set-time.ts" },
  { expectedCode: "TS2540", fixture: "immutable-regexp-last-index-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-regexp-compile.ts" },
  { expectedCode: "TS2542", fixture: "immutable-uint8array-index-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-uint8array-fill.ts" },
  { expectedCode: "TS2339", fixture: "immutable-int32array-fill.ts" },
  { expectedCode: "TS2542", fixture: "immutable-int32array-index-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-buffer-write.ts" },
  { expectedCode: "TS2542", fixture: "immutable-buffer-index-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-buffer-swap16.ts" },
  { expectedCode: "TS2551", fixture: "immutable-dataview-set-uint8.ts" },
  { expectedCode: "TS2339", fixture: "immutable-weakmap-set.ts" },
  { expectedCode: "TS2540", fixture: "immutable-weakmap-nested-write.ts" },
  { expectedCode: "TS2339", fixture: "immutable-weakset-add.ts" },
  { expectedCode: "TS2769", fixture: "empty-cases-scenario.ts" },
  { expectedCode: "TS2769", fixture: "empty-cases-walk.ts" },
  { expectedCode: "TS2555", fixture: "single-value-constant-from.ts" },
  { expectedCode: "TS2322", fixture: "seed-cases-property.ts" },
  { expectedCode: "TS2769", fixture: "seed-cases-scenario.ts" },
  { expectedCode: "TS2769", fixture: "seed-single-scenario.ts" },
  { expectedCode: "TS2769", fixture: "single-run-scenario-input.ts" },
  { expectedCode: "TS2769", fixture: "single-run-dialect-scenario-input.ts" },
  { expectedCode: "TS2769", fixture: "single-run-walk-input.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-variable-property.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-helper-property.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-nested-object.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-array-element.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-union-branch.ts" },
  { expectedCode: "TS2322", fixture: "tuple-union-missing-required-element.ts" },
  { expectedCode: "TS2322", fixture: "nested-empty-record-extra-key.ts" },
  { expectedCode: "TS2322", fixture: "deep-nest-extra-key.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-scenario.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-walk.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-inline-scenario.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-inline-walk.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-dialect-scenario.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-playwright-dialect-walk.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-promise-union-scenario.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-mixed-union-scenario.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-promise-union-walk.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-mixed-union-walk.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-dialect.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-map-key.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-map-value.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-readonly-map.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-set.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-readonly-set.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-nominal-subclass.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-optional-undefined.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-optional-undefined-union.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-map-scenario.ts" },
  { expectedCode: "TS2769", fixture: "extra-key-nominal-walk.ts" },
  { expectedCode: "TS2322", fixture: "disjoint-literal-want.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-scenario.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-scenario-cases.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-scenario-arb.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-dialect-scenario.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-dialect-scenario-cases.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-dialect-scenario-arb.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-walk.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-walk-cases.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-playwright-dialect-walk.ts" },
  { expectedCode: "TS2769", fixture: "sync-any-playwright-dialect-walk-cases.ts" },
  { expectedCode: "TS2322", fixture: "sync-any-property.ts" },
  { expectedCode: "TS2769", fixture: "boundary-empty-kind.ts" },
  { expectedCode: "TS2769", fixture: "boundary-whitespace-kind.ts" },
  { expectedCode: "TS2769", fixture: "boundary-tab-newline-kind.ts" },
  { expectedCode: "TS2769", fixture: "boundary-union-empty-kind.ts" },
  { expectedCode: "TS2769", fixture: "boundary-async-union-empty-kind.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-recursive-tree.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-recursive-list.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-recursive-json-wrapper.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-recursive-map.ts" },
  { expectedCode: "TS2322", fixture: "extra-key-recursive-set.ts" },
];

let batchedResult: TscResult | undefined;

const getBatchedResult = (): TscResult => {
  if (batchedResult === undefined) {
    const batchedFixtures = NEGATIVE_CASES.filter((entry) => !entry.isolated).map(
      (entry) => entry.fixture
    );
    for (const fixture of batchedFixtures) {
      const source = readFileSync(path.join(FIXTURE_DIR, fixture), "utf8");
      if (AUGMENTATION_PATTERN.test(source)) {
        throw new Error(
          `Negative fixture "${fixture}" contains module/global augmentation and must set isolated: true`
        );
      }
    }
    batchedResult = runTsc(batchedFixtures);
  }
  return batchedResult;
};

property({
  cases: NEGATIVE_CASES,
  name: "rejects all adversarial negative fixtures with expected tsc error codes",
  run: (entry) => {
    const result = entry.isolated ? runTsc([entry.fixture]) : getBatchedResult();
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
