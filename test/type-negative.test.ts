import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

import { property } from "../src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");
const FIXTURE_DIR = path.join(ROOT, "test/fixtures/negative");
const AUGMENTATION_PATTERN = /\bdeclare\s+(?:module|global)\b/;
const DIAGNOSTIC_HEADER_PATTERN = /^(.+?)\((\d+),(\d+)\):\s+(?:error|warning|message)\s+(TS\d+):\s+(.*)$/;

interface TscDiagnostic {
  readonly code: string;
  readonly column: number;
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

interface TscResult {
  readonly code: number;
  readonly diagnostics: readonly TscDiagnostic[];
  readonly unparsedLines: readonly string[];
}

const normalizeFilePath = (rawFile: string): string =>
  path.relative(ROOT, path.resolve(ROOT, rawFile)).replaceAll("\\", "/");

const parseTscDiagnostics = (raw: string): {
  readonly diagnostics: readonly TscDiagnostic[];
  readonly unparsedLines: readonly string[];
} => {
  const diagnostics: {
    readonly code: string;
    readonly column: number;
    readonly file: string;
    readonly line: number;
    message: string;
  }[] = [];
  const unparsedLines: string[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const match = DIAGNOSTIC_HEADER_PATTERN.exec(line);
    if (match !== null) {
      const [, rawFile, rawLine, rawColumn, code, message] = match;
      if (
        rawFile !== undefined &&
        rawLine !== undefined &&
        rawColumn !== undefined &&
        code !== undefined &&
        message !== undefined
      ) {
        diagnostics.push({
          code,
          column: Number(rawColumn),
          file: normalizeFilePath(rawFile),
          line: Number(rawLine),
          message,
        });
        continue;
      }
    }
    const current = diagnostics.at(-1);
    if (current !== undefined && /^\s+/.test(line)) {
      current.message = `${current.message}\n${line}`;
      continue;
    }
    if (line.trim().length > 0) {
      unparsedLines.push(line);
    }
  }

  return { diagnostics, unparsedLines };
};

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
  const raw = `${res.stdout ?? ""}${res.stderr ?? ""}`;
  const parsed = parseTscDiagnostics(raw);
  return {
    code: res.status ?? -1,
    diagnostics: parsed.diagnostics,
    unparsedLines: parsed.unparsedLines,
  };
};

interface ExpectedDiagnostic {
  readonly code: string;
  readonly line: number;
  readonly message: string | RegExp;
}

interface NegativeCase {
  readonly expectedCode: string;
  readonly expectedLine: number;
  readonly expectedMessage: string | RegExp;
  readonly extraDiagnostics?: readonly ExpectedDiagnostic[];
  readonly fixture: string;
  readonly isolated?: boolean;
}

const NEGATIVE_CASES: readonly [NegativeCase, NegativeCase, ...NegativeCase[]] = [
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type 'undefined' is not assignable to type 'never'.",
    fixture: "bare-return.ts",
  },
  {
    expectedCode: "TS7030",
    expectedLine: 8,
    expectedMessage: "Not all code paths return a value.",
    extraDiagnostics: [
      { code: "TS2322", line: 8, message: "Type 'undefined' is not assignable to type 'never'." },
    ],
    fixture: "missing-else.ts",
  },
  {
    expectedCode: "TS2741",
    expectedLine: 8,
    expectedMessage: "Property 'count' is missing in type '{ readonly status: 200; }'",
    fixture: "missing-field-direct.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 11,
    expectedMessage: "Property 'count' is missing in type '{ readonly step: \"done\"; }'",
    fixture: "missing-field-early-return.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type 'string' is not assignable to type 'number'.",
    fixture: "type-mismatch.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type 'boolean' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 8, message: "Type 'true' is not assignable to type 'never'." },
    ],
    fixture: "boolean-evidence.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type '{}' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 8, message: "Type '{}' is not assignable to type 'never'." },
    ],
    fixture: "empty-object.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type 'readonly []' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 8, message: "Type 'readonly []' is not assignable to type 'never'." },
    ],
    fixture: "empty-array.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type '{ readonly a?: never; }' is not assignable to type 'never'.",
    fixture: "early-return-empty-object.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type 'Promise<{ doubled: number; }>' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 8, message: "Type '{ readonly doubled: number; }' is not assignable to type 'never'." },
    ],
    fixture: "async-property.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 11,
    expectedMessage: "Property 'a' is missing in type 'Promise<{ a: number; }>'",
    fixture: "async-want.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type 'unknown' is not assignable to type 'never'.",
    fixture: "unknown-return.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 10,
    expectedMessage: "Type 'Promise<unknown>' is not assignable to type 'never'.",
    fixture: "promise-unknown.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 10,
    expectedMessage: "Type 'Promise<any>' is not assignable to type 'never'.",
    fixture: "promise-any.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Type 'Promise<void>' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2769", line: 11, message: "Type '{ readonly ok: 1; }' is not assignable to type 'never'." },
    ],
    fixture: "promise-void.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Type 'Promise<true>' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2769", line: 11, message: "Type '{ readonly ok: 1; }' is not assignable to type 'never'." },
    ],
    fixture: "promise-boolean.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Type 'Promise<{}>' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2769", line: 11, message: "Type '1' is not assignable to type 'never'." },
    ],
    fixture: "promise-empty-object.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 10,
    expectedMessage: "Type 'Promise<{ ok: number; }> | Promise<boolean>' is not assignable to type 'never'.",
    fixture: "promise-union-boolean.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 10,
    expectedMessage: "Type 'false | Promise<{ ok: number; }>' is not assignable to type 'never'.",
    fixture: "mixed-false-promise.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 11,
    expectedMessage: "Type '\"ghost\"' is not assignable to type '\"returned\"'.",
    fixture: "async-unknown-tag-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 15,
    expectedMessage: "Type 'string' is not assignable to type '\"returned\" | \"threw\"'.",
    extraDiagnostics: [
      { code: "TS2769", line: 15, message: "Type 'number' is not assignable to type '1'." },
    ],
    fixture: "async-multi-branch-unknown-tag-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 7,
    expectedMessage: "Type '\"ghost\"' is not assignable to type '\"returned\"'.",
    fixture: "async-unknown-tag-walk.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 11,
    expectedMessage: "Type 'string' is not assignable to type '\"returned\" | \"threw\"'.",
    extraDiagnostics: [
      { code: "TS2769", line: 11, message: "Type 'number' is not assignable to type '1'." },
    ],
    fixture: "async-multi-branch-unknown-tag-walk.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type '(n: number) => number' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 8, message: "Type '(n: number) => number' is not assignable to type 'never'." },
    ],
    fixture: "function-evidence.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 4,
    expectedMessage: "Source has 1 element(s) but target requires 2.",
    extraDiagnostics: [
      { code: "TS2322", line: 6, message: "Type '{ doubled: number; }' is not assignable to type 'never'." },
      { code: "TS2322", line: 8, message: "Type '{ doubled: number; }' is not assignable to type 'never'." },
    ],
    fixture: "single-case-property.ts",
  },
  {
    expectedCode: "TS2345",
    expectedLine: 6,
    expectedMessage: "Argument of type 'number' is not assignable to parameter of type 'Locator | Page'.",
    extraDiagnostics: [
      { code: "TS2339", line: 6, message: "Property 'toBeVisible' does not exist on type 'DomMatchers<Locator | Page>'." },
    ],
    fixture: "dom-non-locator.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 6,
    expectedMessage: "Property 'toBeTruthy' does not exist on type 'DomMatchers<Locator>'.",
    fixture: "dom-sync-matcher-locator.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 6,
    expectedMessage: "Property 'toBeDefined' does not exist on type 'DomMatchers<Locator>'.",
    fixture: "dom-sync-matcher-not.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 6,
    expectedMessage: "Property 'toBeTruthy' does not exist on type 'DomMatchers<Page>'.",
    fixture: "dom-sync-matcher-page.ts",
  },
  {
    expectedCode: "TS2820",
    expectedLine: 9,
    expectedMessage: "Type '\"unknown.spec.999\"' is not assignable to type '\"known.spec.1\" | \"known.spec.2\"'.",
    extraDiagnostics: [
      { code: "TS2322", line: 8, message: "Type '{ value: number; }' is not assignable to type 'never'." },
      { code: "TS2322", line: 10, message: "Type '{ value: number; }' is not assignable to type 'never'." },
    ],
    fixture: "unknown-spec-id.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 11,
    expectedMessage: "Type '\"ghost\"' is not assignable to type '\"done\" | \"first\"'.",
    fixture: "unknown-tag.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 21,
    expectedMessage: "Type '\"canon.unknown\"' is not assignable to type '\"canon.ok\"'.",
    extraDiagnostics: [
      { code: "TS2322", line: 20, message: "Type '{ value: number; }' is not assignable to type 'never'." },
      { code: "TS2322", line: 22, message: "Type '{ value: number; }' is not assignable to type 'never'." },
    ],
    fixture: "spec-registry-dist.ts",
    isolated: true,
  },
  {
    expectedCode: "TS2353",
    expectedLine: 6,
    expectedMessage: "'numRuns' does not exist in type",
    fixture: "num-runs-property.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 10,
    expectedMessage: "'numRuns' does not exist in type",
    fixture: "num-runs-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 19,
    expectedMessage: "Type '\"not.a.registered.canon.id\"' is not assignable to type '\"canon.walk.ok\"'.",
    extraDiagnostics: [
      { code: "TS2769", line: 18, message: "Type 'Promise<{ url: string; }>' is not assignable to type 'never'." },
    ],
    fixture: "walk-unknown-spec-id.ts",
    isolated: true,
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-empty-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-never-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-union-empty-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-whitespace-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-any-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-unicode-nbsp-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-unicode-bom-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-unicode-em-space-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-leading-space-template-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-trailing-space-template-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-empty-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-never-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-any-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-unicode-nbsp-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-unicode-bom-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-unicode-em-space-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-leading-space-template-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-trailing-space-template-spec.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 8,
    expectedMessage: "Type '\"unknown.walk.999\"' is not assignable to type '\"known.walk.1\" | \"known.walk.2\"'.",
    extraDiagnostics: [
      { code: "TS2769", line: 7, message: "Type 'Promise<{ url: string; }>' is not assignable to type 'never'." },
    ],
    fixture: "playwright-dialect-unknown-spec-id.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type '{ readonly [tag]: number; }' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 10, message: "Type '{ readonly [tag]: number; }' is not assignable to type 'never'." },
    ],
    fixture: "symbol-only-object.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type '{ readonly then: () => number; readonly value: number; }' is not assignable to type 'never'.",
    extraDiagnostics: [
      {
        code: "TS2322",
        line: 11,
        message: "Type '{ readonly then: () => number; readonly value: number; }' is not assignable to type 'never'.",
      },
    ],
    fixture: "custom-thenable.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 11,
    expectedMessage: "Type '{ readonly then: object; readonly value: number; }' is not assignable to type 'never'.",
    extraDiagnostics: [
      {
        code: "TS2322",
        line: 13,
        message: "Type '{ readonly then: object; readonly value: number; }' is not assignable to type 'never'.",
      },
    ],
    fixture: "then-object.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 11,
    expectedMessage: "Type '{ readonly then: {}; readonly value: number; }' is not assignable to type 'never'.",
    extraDiagnostics: [
      {
        code: "TS2322",
        line: 13,
        message: "Type '{ readonly then: {}; readonly value: number; }' is not assignable to type 'never'.",
      },
    ],
    fixture: "then-empty-object.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 11,
    expectedMessage: "Type '{ readonly then?: object; readonly value: number; }' is not assignable to type 'never'.",
    extraDiagnostics: [
      {
        code: "TS2322",
        line: 13,
        message: "Type '{ readonly then?: object; readonly value: number; }' is not assignable to type 'never'.",
      },
    ],
    fixture: "then-optional-object.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 11,
    expectedMessage: "Type '{ readonly then: string | object; readonly value: number; }' is not assignable to type 'never'.",
    extraDiagnostics: [
      {
        code: "TS2322",
        line: 13,
        message: "Type '{ readonly then: string | object; readonly value: number; }' is not assignable to type 'never'.",
      },
    ],
    fixture: "then-object-or-string.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type '() => never' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 10, message: "Type '() => { ok: number; }' is not assignable to type 'never'." },
    ],
    fixture: "never-return.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type '() => never' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 6, message: "Type '{ value: number; }' is not assignable to type 'never'." },
    ],
    fixture: "never-want.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Type '() => Promise<never>' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2769", line: 13, message: "Type '() => { readonly ok: 1; }' is not assignable to type 'never'." },
    ],
    fixture: "promise-never.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 5,
    expectedMessage: "Type '() => Promise<never>' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2769", line: 9, message: "Type '() => { readonly ok: 1; }' is not assignable to type 'never'." },
    ],
    fixture: "walk-promise-never.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type 'number[]' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 10, message: "Type 'number[]' is not assignable to type 'never'." },
    ],
    fixture: "array-evidence.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type 'readonly string[]' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 10, message: "Type 'readonly string[]' is not assignable to type 'never'." },
    ],
    fixture: "readonly-array-evidence.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type '[number?]' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 10, message: "Type '[number?]' is not assignable to type 'never'." },
    ],
    fixture: "optional-tuple-evidence.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 15,
    expectedMessage: "Property 'value' is private in type 'PrivateOnly'",
    fixture: "nominal-private-only.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 15,
    expectedMessage: "Property 'value' is protected",
    fixture: "nominal-protected-only.ts",
  },
  {
    expectedCode: "TS2741",
    expectedLine: 15,
    expectedMessage: "Property '#value' is missing in type '{ readonly value: number; }' but required in type 'HashPrivateOnly'.",
    fixture: "nominal-hash-private.ts",
  },
  {
    expectedCode: "TS2741",
    expectedLine: 17,
    expectedMessage: "Property 'cents' is missing in type '{ readonly currency: \"USD\"; }' but required in type 'Money'.",
    fixture: "nominal-mixed-class.ts",
  },
  {
    expectedCode: "TS2741",
    expectedLine: 17,
    expectedMessage: "Property 'cents' is missing in type '{ currency: \"USD\"; }' but required in type 'Money'.",
    fixture: "nominal-nested-class.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 20,
    expectedMessage: "Property 'cents' is missing in type '{ readonly currency: \"USD\"; }' but required in type 'Money'.",
    fixture: "nominal-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 16,
    expectedMessage: "Property 'cents' is missing in type '{ readonly currency: \"USD\"; }' but required in type 'Money'.",
    fixture: "nominal-walk.ts",
  },
  {
    expectedCode: "TS2741",
    expectedLine: 19,
    expectedMessage: "Property 'cents' is missing in type '{ readonly currency: \"USD\"; }' but required in type 'Money'.",
    fixture: "nominal-dialect.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'set' does not exist on type 'ReadonlyMap<string, { readonly count: number; }>'.",
    fixture: "immutable-map-set.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'delete' does not exist on type 'ReadonlyMap<string, { readonly count: number; }>'.",
    fixture: "immutable-map-delete.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'clear' does not exist on type 'ReadonlyMap<string, { readonly count: number; }>'.",
    fixture: "immutable-map-clear.ts",
  },
  {
    expectedCode: "TS2540",
    expectedLine: 6,
    expectedMessage: "Cannot assign to 'count' because it is a read-only property.",
    fixture: "immutable-map-nested-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'add' does not exist on type 'ReadonlySet<{ readonly count: number; }>'.",
    fixture: "immutable-set-add.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'delete' does not exist on type 'ReadonlySet<{ readonly count: number; }>'.",
    fixture: "immutable-set-delete.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'clear' does not exist on type 'ReadonlySet<{ readonly count: number; }>'.",
    fixture: "immutable-set-clear.ts",
  },
  {
    expectedCode: "TS2540",
    expectedLine: 5,
    expectedMessage: "Cannot assign to 'count' because it is a read-only property.",
    fixture: "immutable-set-nested-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'set' does not exist on type 'ReadonlyURLSearchParams'.",
    fixture: "immutable-urlsearchparams-set.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'append' does not exist on type 'ReadonlyURLSearchParams'.",
    fixture: "immutable-urlsearchparams-append.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'delete' does not exist on type 'ReadonlyURLSearchParams'.",
    fixture: "immutable-urlsearchparams-delete.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'sort' does not exist on type 'ReadonlyURLSearchParams'.",
    fixture: "immutable-urlsearchparams-sort.ts",
  },
  {
    expectedCode: "TS2540",
    expectedLine: 4,
    expectedMessage: "Cannot assign to 'pathname' because it is a read-only property.",
    fixture: "immutable-url-pathname-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'set' does not exist on type 'ReadonlyURLSearchParams'.",
    fixture: "immutable-url-searchparams-set.ts",
  },
  {
    expectedCode: "TS2551",
    expectedLine: 4,
    expectedMessage: "Property 'setTime' does not exist on type 'ReadonlyDate'.",
    fixture: "immutable-date-set-time.ts",
  },
  {
    expectedCode: "TS2540",
    expectedLine: 4,
    expectedMessage: "Cannot assign to 'lastIndex' because it is a read-only property.",
    fixture: "immutable-regexp-last-index-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'compile' does not exist on type 'ReadonlyRegExp'.",
    fixture: "immutable-regexp-compile.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 4,
    expectedMessage: "Index signature in type 'ReadonlyUint8Array' only permits reading.",
    fixture: "immutable-uint8array-index-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'fill' does not exist on type 'ReadonlyUint8Array'.",
    fixture: "immutable-uint8array-fill.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'fill' does not exist on type 'ReadonlyInt32Array'.",
    fixture: "immutable-int32array-fill.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 4,
    expectedMessage: "Index signature in type 'ReadonlyInt32Array' only permits reading.",
    fixture: "immutable-int32array-index-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'write' does not exist on type 'ReadonlyBufferView<Buffer<ArrayBufferLike>, false, false>'.",
    fixture: "immutable-buffer-write.ts",
  },
  {
    expectedCode: "TS2540",
    expectedLine: 4,
    expectedMessage: "Cannot assign to 'label' because it is a read-only property.",
    extraDiagnostics: [
      { code: "TS2540", line: 5, message: "Cannot assign to 'label' because it is a read-only property." },
      { code: "TS2339", line: 6, message: "Property 'metadata' does not exist on type 'ReadonlyBufferView<Buffer<ArrayBuffer>, false, false>'." },
      { code: "TS2339", line: 7, message: "Property 'metadata' does not exist on type 'ReadonlyBufferView<Buffer<ArrayBufferLike>, false, false>'." },
      { code: "TS2542", line: 9, message: "only permits reading." },
      { code: "TS2542", line: 10, message: "only permits reading." },
      { code: "TS2540", line: 12, message: "Cannot assign to 'label' because it is a read-only property." },
    ],
    fixture: "immutable-buffer-augmented-view.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 4,
    expectedMessage: "Index signature in type",
    fixture: "immutable-buffer-index-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'swap16' does not exist on type",
    fixture: "immutable-buffer-swap16.ts",
  },
  {
    expectedCode: "TS2551",
    expectedLine: 4,
    expectedMessage: "Property 'setUint8' does not exist on type 'ReadonlyDataView'.",
    fixture: "immutable-dataview-set-uint8.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'set' does not exist on type 'ReadonlyWeakMap<object, { readonly count: number; }>'.",
    fixture: "immutable-weakmap-set.ts",
  },
  {
    expectedCode: "TS2540",
    expectedLine: 7,
    expectedMessage: "Cannot assign to 'count' because it is a read-only property.",
    fixture: "immutable-weakmap-nested-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'add' does not exist on type 'ReadonlyWeakSet<object>'.",
    fixture: "immutable-weakset-add.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 8,
    expectedMessage: "Source has 0 element(s) but target requires 1.",
    extraDiagnostics: [
      { code: "TS2769", line: 10, message: "Type 'Promise<{ x: never; }>' is not assignable to type 'never'." },
      { code: "TS2769", line: 12, message: "Type '{ x: never; }' is not assignable to type 'never'." },
    ],
    fixture: "empty-cases-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 4,
    expectedMessage: "Source has 0 element(s) but target requires 1.",
    extraDiagnostics: [
      { code: "TS2769", line: 6, message: "Type 'Promise<{ x: never; }>' is not assignable to type 'never'." },
      { code: "TS2769", line: 8, message: "Type '{ x: never; }' is not assignable to type 'never'." },
    ],
    fixture: "empty-cases-walk.ts",
  },
  {
    expectedCode: "TS2555",
    expectedLine: 3,
    expectedMessage: "Expected at least 2 arguments, but got 1.",
    fixture: "single-value-constant-from.ts",
  },
  {
    expectedCode: "TS2345",
    expectedLine: 3,
    expectedMessage: /Types of property 'seed' are incompatible\.\s+Type 'number' is not assignable to type 'SeedRequiresArb'\./,
    fixture: "seed-cases-property.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 6,
    expectedMessage: "Property 'fail' does not exist on type 'Readonly<Omit<TestInfo, OmittedTestInfoKeys>>'.",
    extraDiagnostics: [
      { code: "TS2339", line: 7, message: "Property 'skip' does not exist on type 'Readonly<Omit<TestInfo, OmittedTestInfoKeys>>'." },
      { code: "TS2339", line: 8, message: "Property 'fixme' does not exist on type 'Readonly<Omit<TestInfo, OmittedTestInfoKeys>>'." },
      { code: "TS2339", line: 9, message: "Property 'slow' does not exist on type 'Readonly<Omit<TestInfo, OmittedTestInfoKeys>>'." },
      { code: "TS2551", line: 10, message: "Property 'setTimeout' does not exist on type 'Readonly<Omit<TestInfo, OmittedTestInfoKeys>>'. Did you mean 'timeout'?" },
      { code: "TS2339", line: 11, message: "Property 'expectedStatus' does not exist on type 'Readonly<Omit<TestInfo, OmittedTestInfoKeys>>'." },
    ],
    fixture: "walk-testinfo-outcome-control.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 6,
    expectedMessage: "Property 'then' does not exist on type '{ id: number; }'.",
    extraDiagnostics: [
      { code: "TS7006", line: 6, message: "Parameter 'v' implicitly has an 'any' type." },
      { code: "TS2339", line: 14, message: "Property 'then' does not exist on type '{ id: number; }'." },
      { code: "TS7006", line: 14, message: "Parameter 'v' implicitly has an 'any' type." },
      { code: "TS2339", line: 22, message: "Property 'then' does not exist on type '{ id: number; } | { id: number; }'." },
      { code: "TS7006", line: 22, message: "Parameter 'v' implicitly has an 'any' type." },
      { code: "TS2339", line: 31, message: "Property 'then' does not exist on type '{ id: number; }'." },
      { code: "TS7006", line: 31, message: "Parameter 'v' implicitly has an 'any' type." },
    ],
    fixture: "boundary-explicit-promise-world.ts",
  },
  {
    expectedCode: "TS2344",
    expectedLine: 4,
    expectedMessage: "Type 'Promise<{ id: number; }>' does not satisfy the constraint 'string'.",
    extraDiagnostics: [
      { code: "TS2375", line: 8, message: "Type 'RuntimeBoundary<K, Awaited<W>>' is not assignable to type 'RuntimeBoundary<K, W>'" },
      { code: "TS2339", line: 14, message: "Property 'then' does not exist on type '{ id: number; }'." },
      { code: "TS7006", line: 14, message: "Parameter 'v' implicitly has an 'any' type." },
    ],
    fixture: "boundary-generic-unresolved-world.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 6,
    expectedMessage: /Types of property 'seed' are incompatible\.\s+Type 'number' is not assignable to type 'SeedRequiresArb'\./,
    fixture: "seed-cases-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 6,
    expectedMessage: /Types of property 'seed' are incompatible\.\s+Type 'number' is not assignable to type 'SeedRequiresArb'\./,
    fixture: "seed-single-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Type 'void' is not assignable to type '{ readonly id: string; }'.",
    extraDiagnostics: [
      { code: "TS7006", line: 9, message: "Parameter '_w' implicitly has an 'any' type." },
      { code: "TS2769", line: 11, message: "Type 'void' is not assignable to type '{ readonly id: string; }'." },
    ],
    fixture: "single-run-scenario-input.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 10,
    expectedMessage: "Type 'void' is not assignable to type '{ readonly id: string; }'.",
    extraDiagnostics: [
      { code: "TS7006", line: 10, message: "Parameter '_w' implicitly has an 'any' type." },
      { code: "TS2769", line: 12, message: "Type 'void' is not assignable to type '{ readonly id: string; }'." },
    ],
    fixture: "single-run-dialect-scenario-input.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 5,
    expectedMessage: "Type 'void' is not assignable to type '{ readonly route: string; }'.",
    extraDiagnostics: [
      { code: "TS7031", line: 5, message: "Binding element 'page' implicitly has an 'any' type." },
      { code: "TS2769", line: 9, message: "Type 'void' is not assignable to type '{ readonly route: string; }'." },
    ],
    fixture: "single-run-walk-input.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-variable-property.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 13,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-helper-property.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "The types of 'outer.extra' are incompatible",
    fixture: "extra-key-nested-object.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 12,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-array-element.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 16,
    expectedMessage: "readonly extra: string",
    fixture: "extra-key-union-branch.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "Source has 1 element(s) but target requires 2.",
    fixture: "tuple-union-missing-required-element.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "The types of 'meta.typo' are incompatible",
    fixture: "nested-empty-record-extra-key.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 20,
    expectedMessage: "The types of 'next.next.next.next.next.next.next.next.typo' are incompatible",
    fixture: "deep-nest-extra-key.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 20,
    expectedMessage: "The types of 'next.next.next.next.next.next.next.next.next.next.next.next.typo' are incompatible",
    fixture: "deep-nest-12-extra-key.ts",
  },
  {
    expectedCode: "TS5115",
    expectedLine: 12,
    expectedMessage: "Instantiations of the following types appear infinitely circular",
    fixture: "deep-nest-16-extra-key.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 12,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-walk.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 11,
    expectedMessage: "Type '\"nope\"' is not assignable to type 'never'.",
    fixture: "extra-key-inline-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 7,
    expectedMessage: "Type '\"nope\"' is not assignable to type 'never'.",
    fixture: "extra-key-inline-walk.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 12,
    expectedMessage: "Type '\"nope\"' is not assignable to type 'never'.",
    fixture: "extra-key-dialect-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Type '\"nope\"' is not assignable to type 'never'.",
    fixture: "extra-key-playwright-dialect-walk.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 16,
    expectedMessage: "readonly extra: \"nope\"",
    fixture: "extra-key-promise-union-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 16,
    expectedMessage: "readonly extra: \"nope\"",
    fixture: "extra-key-mixed-union-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 12,
    expectedMessage: "readonly extra: \"nope\"",
    fixture: "extra-key-promise-union-walk.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 12,
    expectedMessage: "readonly extra: \"nope\"",
    fixture: "extra-key-mixed-union-walk.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 14,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-dialect.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 11,
    expectedMessage: "Type 'Map<{ extra: boolean; id: number; }, { count: number; }>' is not assignable to type 'never'.",
    fixture: "extra-key-map-key.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "Type 'Map<string, { count: number; extra: boolean; }>' is not assignable to type 'never'.",
    fixture: "extra-key-map-value.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 12,
    expectedMessage: "Type 'ReadonlyMap<string, { readonly count: number; readonly extra: boolean; }>' is not assignable to type 'never'.",
    fixture: "extra-key-readonly-map.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "Type 'Set<{ count: number; extra: boolean; }>' is not assignable to type 'never'.",
    fixture: "extra-key-set.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 12,
    expectedMessage: "Type 'ReadonlySet<{ readonly count: number; readonly extra: boolean; }>' is not assignable to type 'never'.",
    fixture: "extra-key-readonly-set.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 25,
    expectedMessage: "Types of property 'tag' are incompatible.",
    fixture: "extra-key-nominal-subclass.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-optional-undefined.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 17,
    expectedMessage: "Types of property 'bogus' are incompatible.",
    fixture: "extra-key-optional-undefined-union.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 12,
    expectedMessage: "Type 'Map<string, { count: number; extra: string; }>' is not assignable to type 'never'.",
    fixture: "extra-key-map-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 24,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-nominal-walk.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type '\"err\"' is not assignable to type 'never'.",
    fixture: "disjoint-literal-want.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 10,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 11,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-scenario-cases.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 11,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-scenario-arb.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 11,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-dialect-scenario.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 12,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-dialect-scenario-cases.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 12,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-dialect-scenario-arb.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 7,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-walk.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 8,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-walk-cases.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 8,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-playwright-dialect-walk.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-playwright-dialect-walk-cases.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Type 'any' is not assignable to type 'never'.",
    fixture: "sync-any-property.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 4,
    expectedMessage: "Type 'string' is not assignable to type 'never'.",
    fixture: "boundary-empty-kind.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 4,
    expectedMessage: "Type 'string' is not assignable to type 'never'.",
    fixture: "boundary-whitespace-kind.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 4,
    expectedMessage: "Type 'string' is not assignable to type 'never'.",
    fixture: "boundary-tab-newline-kind.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type '\"\"' is not assignable to type 'never'.",
    fixture: "boundary-union-empty-kind.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 4,
    expectedMessage: "Type 'string' is not assignable to type 'never'.",
    fixture: "boundary-async-union-empty-kind.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 23,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-recursive-tree.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 23,
    expectedMessage: "The types of 'next.extra' are incompatible",
    fixture: "extra-key-recursive-list.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 25,
    expectedMessage: "Types of property 'extra' are incompatible.",
    fixture: "extra-key-recursive-json-wrapper.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 19,
    expectedMessage: "Type 'Map<string, { value: number; children: { value: number; children: never[]; extra: number; }[]; }>' is not assignable to type 'never'.",
    fixture: "extra-key-recursive-map.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 19,
    expectedMessage: "Type 'Set<{ value: number; children: { value: number; children: never[]; extra: number; }[]; }>' is not assignable to type 'never'.",
    fixture: "extra-key-recursive-set.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type '`${string} ${string}`' is not assignable to type 'never'.",
    fixture: "boundary-middle-space-template-kind.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-middle-space-template-spec.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "dialect-middle-unicode-space-template-spec.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 5,
    expectedMessage: "Index signature in type",
    fixture: "immutable-buffer-foreach-write.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'write' does not exist on type",
    fixture: "immutable-buffer-slice-method-write.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 4,
    expectedMessage: "Index signature in type",
    fixture: "immutable-buffer-slice-write.ts",
  },
  {
    expectedCode: "TS2540",
    expectedLine: 8,
    expectedMessage: "Cannot assign to 'label' because it is a read-only property.",
    fixture: "immutable-date-subclass-field-write.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 12,
    expectedMessage: "Type 'Date' is not assignable to type",
    fixture: "immutable-date-subclass-missing-field.ts",
  },
  {
    expectedCode: "TS2739",
    expectedLine: 17,
    expectedMessage: "Type 'Date' is missing the following properties from type 'NamedDate': name, #stamp, stamp",
    fixture: "immutable-date-subclass-missing-nominal.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'exec' does not exist on type",
    fixture: "immutable-regexp-exec.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 4,
    expectedMessage: "Property 'test' does not exist on type",
    fixture: "immutable-regexp-test.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 5,
    expectedMessage: "Index signature in type",
    fixture: "immutable-uint8array-foreach-write.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 5,
    expectedMessage: "Index signature in type",
    fixture: "immutable-uint8array-map-callback-write.ts",
  },
  {
    expectedCode: "TS2542",
    expectedLine: 4,
    expectedMessage: "Index signature in type",
    fixture: "immutable-uint8array-subarray-write.ts",
  },
  {
    expectedCode: "TS2551",
    expectedLine: 25,
    expectedMessage: "Property 'setTime' does not exist on type",
    extraDiagnostics: [
      { code: "TS2540", line: 26, message: "Cannot assign to 'label' because it is a read-only property." },
      { code: "TS2540", line: 27, message: "Cannot assign to 'lastIndex' because it is a read-only property." },
      { code: "TS2339", line: 28, message: "Property 'test' does not exist on type" },
      { code: "TS2542", line: 29, message: "Index signature in type" },
      { code: "TS2339", line: 30, message: "Property 'fill' does not exist on type" },
      { code: "TS2542", line: 31, message: "Index signature in type" },
      { code: "TS2540", line: 32, message: "Cannot assign to 'pathname' because it is a read-only property." },
      { code: "TS2339", line: 33, message: "Property 'set' does not exist on type 'ReadonlyURLSearchParams'." },
    ],
    fixture: "immutable-nominal-builtin-mutation.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "Property '#secret' is missing in type 'Date' but required in type 'SecretDate'.",
    extraDiagnostics: [
      { code: "TS2344", line: 9, message: "Property '#secret' is missing in type 'Date' but required in type 'SecretDate'." },
      { code: "TS2344", line: 10, message: "Property '#secret' is missing in type 'Date' but required in type 'SecretDate'." },
    ],
    fixture: "nominal-builtin-expected-union.ts",
  },
  {
    expectedCode: "TS2739",
    expectedLine: 9,
    expectedMessage: "Type 'Map<number, string>' is missing the following properties from type 'NamedMap': #stamp, name, stamp",
    extraDiagnostics: [
      { code: "TS2739", line: 15, message: "Type 'Set<number>' is missing the following properties from type 'NamedSet': #stamp, name, stamp" },
      { code: "TS2322", line: 22, message: "Type 'Map<number, string>' is missing the following properties from type 'NamedMap': #stamp, name, stamp" },
      { code: "TS2344", line: 23, message: "Type 'Map<number, string>' is missing the following properties from type 'NamedMap': #stamp, name, stamp" },
      { code: "TS2344", line: 24, message: "Type 'Map<number, string>' is missing the following properties from type 'NamedMap': #stamp, name, stamp" },
    ],
    fixture: "nominal-collection-identity.ts",
  },
  {
    expectedCode: "TS2339",
    expectedLine: 10,
    expectedMessage: "Property 'set' does not exist on type",
    extraDiagnostics: [
      { code: "TS2540", line: 11, message: "Cannot assign to 'name' because it is a read-only property." },
      { code: "TS2540", line: 13, message: "Cannot assign to 'count' because it is a read-only property." },
      { code: "TS2339", line: 14, message: "Property 'add' does not exist on type" },
      { code: "TS2540", line: 15, message: "Cannot assign to 'name' because it is a read-only property." },
      { code: "TS2339", line: 16, message: "Property 'push' does not exist on type" },
      { code: "TS2542", line: 17, message: "Index signature in type" },
      { code: "TS2540", line: 18, message: "Cannot assign to 'name' because it is a read-only property." },
      { code: "TS2339", line: 19, message: "Property 'push' does not exist on type" },
      { code: "TS2322", line: 20, message: "is not assignable to type 'TaggedRows'." },
    ],
    fixture: "immutable-collection-subclass-mutation.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 10,
    expectedMessage: "Type 'Map<number, string> & { label: string; } & { extra: number; }' is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 16, message: "Type 'Set<number> & { label: string; } & { extra: number; }' is not assignable to type 'never'." },
      { code: "TS2322", line: 22, message: "Type 'number[] & { label: string; } & { extra: number; }' is not assignable to type 'never'." },
      { code: "TS2322", line: 28, message: "Type 'Map<number, string> & { label: string; } & { meta: { count: number; extra: number; }; }' is not assignable to type 'never'." },
    ],
    fixture: "collection-extra-own-field.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 6,
    expectedMessage: "Type 'string' is not assignable to type 'number'.",
    extraDiagnostics: [
      { code: "TS2322", line: 7, message: "Type 'number' is not assignable to type 'string'." },
      { code: "TS2322", line: 8, message: "Type 'string' is not assignable to type 'number'." },
    ],
    fixture: "variadic-tuple-positions.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 8,
    expectedMessage: "is not assignable to type 'never'.",
    extraDiagnostics: [
      { code: "TS2322", line: 9, message: "is not assignable to type 'never'." },
      { code: "TS2322", line: 10, message: "is not assignable to type 'never'." },
      { code: "TS2322", line: 11, message: "is not assignable to type 'never'." },
    ],
    fixture: "variadic-tuple-extra-position.ts",
  },
  {
    expectedCode: "TS2554",
    expectedLine: 3,
    expectedMessage: "Expected 1 arguments, but got 0.",
    fixture: "playwright-dialect-middle-space-template-spec.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 9,
    expectedMessage: "No overload matches this call.",
    fixture: "single-run-scenario-explicit-generic-want-arg.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 9,
    expectedMessage: "Type '{ boundary: RuntimeBoundary<\"mem\", { ok: number; }>; name: string; run: () => { n: number; }; spec: [string]; want: (x: { id: number; }) => { n: number; }; }' is not assignable to type",
    fixture: "single-run-scenario-options-explicit-generic.ts",
  },
  {
    expectedCode: "TS2769",
    expectedLine: 5,
    expectedMessage: "No overload matches this call.",
    fixture: "single-run-walk-explicit-generic-want-arg.ts",
  },
  {
    expectedCode: "TS2322",
    expectedLine: 3,
    expectedMessage: "Type '{ name: string; run: () => Promise<{ n: number; }>; spec: [string]; want: (x: { id: number; }) => { n: number; }; }' is not assignable to type",
    fixture: "single-run-walk-options-explicit-generic.ts",
  },
];

const matchesMessage = (actual: string, expected: string | RegExp): boolean =>
  typeof expected === "string" ? actual.includes(expected) : expected.test(actual);

const formatDiagnostic = (diag: TscDiagnostic): string =>
  `${diag.file}(${diag.line},${diag.column}): ${diag.code}: ${diag.message}`;

const validateFixtureDiagnostics = (
  fixturePath: string,
  actualDiagnostics: readonly TscDiagnostic[],
  expectedDiagnostics: readonly ExpectedDiagnostic[]
): string | undefined => {
  const remaining = [...actualDiagnostics];
  const missing: string[] = [];

  for (const expected of expectedDiagnostics) {
    const matchIndex = remaining.findIndex(
      (diag) =>
        diag.line === expected.line &&
        diag.code === expected.code &&
        matchesMessage(diag.message, expected.message)
    );
    if (matchIndex === -1) {
      missing.push(
        `expected ${fixturePath}:${expected.line} ${expected.code} matching ${String(expected.message)}`
      );
    } else {
      remaining.splice(matchIndex, 1);
    }
  }

  const problems: string[] = [...missing];
  if (remaining.length > 0) {
    problems.push(
      `unexpected diagnostics:\n${remaining.map((diag) => `  - ${formatDiagnostic(diag)}`).join("\n")}`
    );
  }
  if (problems.length === 0) return undefined;
  return [
    ...problems,
    `actual diagnostics:\n${actualDiagnostics.map((diag) => `  - ${formatDiagnostic(diag)}`).join("\n")}`,
  ].join("\n");
};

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
  name: "rejects all adversarial negative fixtures with expected tsc diagnostics by line, code, and message",
  run: (entry) => {
    const result = entry.isolated ? runTsc([entry.fixture]) : getBatchedResult();
    const srcErrors = result.diagnostics.filter(
      (diag) => diag.file.startsWith("src/") || diag.file.startsWith("dist/")
    );
    const fixturePath = `test/fixtures/negative/${entry.fixture}`;
    const fixtureDiagnostics = result.diagnostics.filter((diag) => diag.file === fixturePath);
    const expectedDiagnostics: readonly ExpectedDiagnostic[] = [
      {
        code: entry.expectedCode,
        line: entry.expectedLine,
        message: entry.expectedMessage,
      },
      ...(entry.extraDiagnostics ?? []),
    ];
    const validationError = validateFixtureDiagnostics(
      fixturePath,
      fixtureDiagnostics,
      expectedDiagnostics
    );
    return {
      exitZero: result.code === 0,
      fixture: entry.fixture,
      srcErrorCount: srcErrors.length,
      unparsedErrorCount: result.unparsedLines.length,
      validation: validationError ?? "ok",
    };
  },
  spec: ["evidence.types.negative"],
  timeout: 30_000,
  want: (entry) => ({
    exitZero: false,
    fixture: entry.fixture,
    srcErrorCount: 0,
    unparsedErrorCount: 0,
    validation: "ok",
  }),
});
