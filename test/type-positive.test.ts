import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { property } from "../src/index.js";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");

const runTscOnSnippet = (source: string): { readonly code: number; readonly output: string } => {
  const dir = mkdtempSync(path.join(tmpdir(), "evidence-pos-types-"));
  try {
    const file = path.join(dir, "check.ts");
    writeFileSync(file, source, "utf8");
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
        file,
      ],
      { cwd: ROOT, encoding: "utf8" }
    );
    return {
      code: res.status ?? -1,
      output: `${res.stdout ?? ""}${res.stderr ?? ""}`.trim(),
    };
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
};

interface PositiveCase {
  readonly id: string;
  readonly source: string;
}

const INDEX_PATH = JSON.stringify(path.join(ROOT, "src/index.js"));
const HARNESS_PATH = JSON.stringify(path.join(ROOT, "src/harness.js"));
const PLAYWRIGHT_PATH = JSON.stringify(path.join(ROOT, "src/playwright.js"));

const POSITIVE_CASES: readonly [PositiveCase, PositiveCase, ...PositiveCase[]] = [
  {
    id: "symbol-only-spec-registry-falls-back-to-string",
    source: [
      `import { createDialect, property } from ${INDEX_PATH};`,
      `import { createPlaywrightDialect, walk } from ${PLAYWRIGHT_PATH};`,
      `import type { SpecId } from ${INDEX_PATH};`,
      "",
      "declare const marker: unique symbol;",
      `declare module ${INDEX_PATH} {`,
      "  interface SpecRegistry {",
      "    [marker]: true;",
      "  }",
      "}",
      "",
      "const assertString: string = '' as SpecId;",
      "const assertSpecId: SpecId = 'any.spec.id';",
      "void assertString; void assertSpecId;",
      "",
      "const d = createDialect();",
      "const pw = createPlaywrightDialect();",
      "d.property({ cases: [1, 2], name: 'ok', run: (n) => ({ n }), spec: ['any.id'], want: (n) => ({ n }) });",
      "property({ cases: [1, 2], name: 'ok', run: (n) => ({ n }), spec: ['any.id'], want: (n) => ({ n }) });",
      "pw.walk({ name: 'ok', run: async ({ page }) => ({ url: page.url() }), spec: ['any.id'], want: () => ({ url: 'x' }) });",
      "walk({ name: 'ok', run: async ({ page }) => ({ url: page.url() }), spec: ['any.id'], want: () => ({ url: 'x' }) });",
    ].join("\n"),
  },
  {
    id: "symbol-and-blank-keys-stripped-leaving-valid-string-keys",
    source: [
      `import { createDialect, property } from ${INDEX_PATH};`,
      `import { createPlaywrightDialect, walk } from ${PLAYWRIGHT_PATH};`,
      `import type { SpecId } from ${INDEX_PATH};`,
      "",
      "declare const marker: unique symbol;",
      `declare module ${INDEX_PATH} {`,
      "  interface SpecRegistry {",
      "    [marker]: true;",
      '    "": true;',
      '    "   ": true;',
      '    "canon.valid.1": true;',
      "  }",
      "}",
      "",
      'const exactCheck: SpecId = "canon.valid.1";',
      'const narrowCheck: "canon.valid.1" = exactCheck;',
      "void narrowCheck;",
      "",
      "const d = createDialect();",
      "const pw = createPlaywrightDialect();",
      'd.property({ cases: [1, 2], name: "ok", run: (n) => ({ n }), spec: ["canon.valid.1"], want: (n) => ({ n }) });',
      'property({ cases: [1, 2], name: "ok", run: (n) => ({ n }), spec: ["canon.valid.1"], want: (n) => ({ n }) });',
      'pw.walk({ name: "ok", run: async ({ page }) => ({ url: page.url() }), spec: ["canon.valid.1"], want: () => ({ url: "x" }) });',
      'walk({ name: "ok", run: async ({ page }) => ({ url: page.url() }), spec: ["canon.valid.1"], want: () => ({ url: "x" }) });',
    ].join("\n"),
  },
  {
    id: "blank-only-spec-registry-falls-back-to-string",
    source: [
      `import { createDialect } from ${INDEX_PATH};`,
      `import { createPlaywrightDialect } from ${PLAYWRIGHT_PATH};`,
      `import type { SpecId } from ${INDEX_PATH};`,
      "",
      `declare module ${INDEX_PATH} {`,
      "  interface SpecRegistry {",
      '    "": true;',
      '    "  \t  ": true;',
      "  }",
      "}",
      "",
      'const check: SpecId = "fallback.ok";',
      "void check;",
      "void createDialect();",
      "void createPlaywrightDialect();",
    ].join("\n"),
  },
  {
    id: "unicode-blank-only-spec-registry-falls-back-to-string",
    source: [
      `import { createDialect } from ${INDEX_PATH};`,
      `import { createPlaywrightDialect } from ${PLAYWRIGHT_PATH};`,
      `import type { SpecId } from ${INDEX_PATH};`,
      "",
      `declare module ${INDEX_PATH} {`,
      "  interface SpecRegistry {",
      '    "\\u00A0": true;',
      '    "\\uFEFF": true;',
      '    "\\u2003": true;',
      "  }",
      "}",
      "",
      'const check: SpecId = "fallback.ok";',
      "void check;",
      "void createDialect();",
      "void createPlaywrightDialect();",
    ].join("\n"),
  },
  {
    id: "scoped-dialect-and-playwright-dialect-with-valid-unions",
    source: [
      `import { createDialect } from ${INDEX_PATH};`,
      `import { createPlaywrightDialect } from ${PLAYWRIGHT_PATH};`,
      "",
      'type CanonId = "spec.a" | "spec.b";',
      "type TemplateId = `spec.${string}`;",
      'type PaddedId = "  spec.a  ";',
      "const d1 = createDialect();",
      "const d2 = createDialect<string>();",
      "const d3 = createDialect<CanonId>();",
      "const d4 = createDialect<TemplateId>();",
      "const d5 = createDialect<PaddedId>();",
      "const p1 = createPlaywrightDialect();",
      "const p2 = createPlaywrightDialect<string>();",
      "const p3 = createPlaywrightDialect<CanonId>();",
      "const p4 = createPlaywrightDialect<TemplateId>();",
      "const p5 = createPlaywrightDialect<PaddedId>();",
      'd1.property({ cases: [1, 2], name: "d1", run: (n) => ({ n }), spec: ["any"], want: (n) => ({ n }) });',
      'd2.property({ cases: [1, 2], name: "d2", run: (n) => ({ n }), spec: ["any"], want: (n) => ({ n }) });',
      'd3.property({ cases: [1, 2], name: "d3", run: (n) => ({ n }), spec: ["spec.a"], want: (n) => ({ n }) });',
      'd4.property({ cases: [1, 2], name: "d4", run: (n) => ({ n }), spec: ["spec.dynamic"], want: (n) => ({ n }) });',
      'd5.property({ cases: [1, 2], name: "d5", run: (n) => ({ n }), spec: ["  spec.a  "], want: (n) => ({ n }) });',
      'p1.walk({ name: "p1", run: async ({ page }) => ({ url: page.url() }), spec: ["any"], want: () => ({ url: "x" }) });',
      'p2.walk({ name: "p2", run: async ({ page }) => ({ url: page.url() }), spec: ["any"], want: () => ({ url: "x" }) });',
      'p3.walk({ name: "p3", run: async ({ page }) => ({ url: page.url() }), spec: ["spec.b"], want: () => ({ url: "x" }) });',
      'p4.walk({ name: "p4", run: async ({ page }) => ({ url: page.url() }), spec: ["spec.dynamic"], want: () => ({ url: "x" }) });',
      'p5.walk({ name: "p5", run: async ({ page }) => ({ url: page.url() }), spec: ["  spec.a  "], want: () => ({ url: "x" }) });',
    ].join("\n"),
  },
  {
    id: "non-callable-then-shapes-allowed-by-sync-only",
    source: [
      `import { property } from ${INDEX_PATH};`,
      "",
      "const withStringThen = (n: number): { readonly then: string; readonly value: number } => ({",
      '  then: `step-${n}`,',
      "  value: n,",
      "});",
      "const withLabeledObjectThen = (n: number): { readonly then: { readonly label: string }; readonly value: number } => ({",
      '  then: { label: `step-${n}` },',
      "  value: n,",
      "});",
      "const withOptionalNeverThen = (n: number): { readonly then?: never; readonly value: number } => ({",
      "  value: n,",
      "});",
      "",
      'property({ cases: [1, 2], name: "string then", run: withStringThen, spec: ["pos.then.string"], want: withStringThen });',
      'property({ cases: [1, 2], name: "object label then", run: withLabeledObjectThen, spec: ["pos.then.label"], want: withLabeledObjectThen });',
      'property({ cases: [1, 2], name: "optional never then", run: withOptionalNeverThen, spec: ["pos.then.optional-never"], want: withOptionalNeverThen });',
    ].join("\n"),
  },
  {
    id: "mint-runtime-boundary-valid-kinds-preserve-exact-inference",
    source: [
      `import { mintRuntimeBoundary } from ${HARNESS_PATH};`,
      `import type { RuntimeBoundary, ValidSpec } from ${HARNESS_PATH};`,
      "",
      "type AssertEqual<A, B> =",
      "  (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : never;",
      "",
      "const literalBoundary = mintRuntimeBoundary({",
      '  kind: "mem",',
      "  open: () => ({ ok: 1 as const }),",
      "});",
      'const literalCheck: AssertEqual<typeof literalBoundary, RuntimeBoundary<"mem", { ok: 1 }>> = true;',
      "",
      "const paddedBoundary = mintRuntimeBoundary({",
      '  kind: " mem ",',
      "  open: () => ({ ok: 1 as const }),",
      "});",
      'const paddedCheck: AssertEqual<typeof paddedBoundary, RuntimeBoundary<" mem ", { ok: 1 }>> = true;',
      "",
      'declare const unionKind: "mem" | "pg";',
      "const unionBoundary = mintRuntimeBoundary({",
      "  kind: unionKind,",
      "  open: () => ({ ok: 1 as const }),",
      "});",
      'const unionCheck: AssertEqual<typeof unionBoundary, RuntimeBoundary<"mem" | "pg", { ok: 1 }>> = true;',
      "",
      "declare const dynamicKind: string;",
      "const dynamicBoundary = mintRuntimeBoundary({",
      "  kind: dynamicKind,",
      "  open: () => ({ ok: 1 as const }),",
      "});",
      "const dynamicCheck: AssertEqual<typeof dynamicBoundary, RuntimeBoundary<string, { ok: 1 }>> = true;",
      "",
      "const asyncUnionBoundary = mintRuntimeBoundary({",
      '  kind: "mixed",',
      "  open: () =>",
      "    Math.random() < 0",
      '      ? { mode: "sync" as const }',
      '      : Promise.resolve({ mode: "async" as const }),',
      "});",
      "const asyncUnionCheck: AssertEqual<",
      "  typeof asyncUnionBoundary,",
      '  RuntimeBoundary<"mixed", { mode: "sync" } | { mode: "async" }>',
      "> = true;",
      "",
      "const wrapBoundary = <K extends string, W>(",
      "  kind: K & ValidSpec<K>,",
      "  open: () => W",
      "): RuntimeBoundary<K, W> => mintRuntimeBoundary<K, W>({ kind, open });",
      'const wrappedBoundary = wrapBoundary("wrapped", () => ({ ok: 1 as const }));',
      'const wrappedCheck: AssertEqual<typeof wrappedBoundary, RuntimeBoundary<"wrapped", { ok: 1 }>> = true;',
      "",
      "void literalCheck; void paddedCheck; void unionCheck; void dynamicCheck; void asyncUnionCheck; void wrappedCheck;",
    ].join("\n"),
  },
];

property({
  cases: POSITIVE_CASES,
  name: "compiles valid dialect factories and SpecRegistry augmentations with zero diagnostics",
  run: (entry) => {
    const result = runTscOnSnippet(entry.source);
    return {
      code: result.code,
      id: entry.id,
      output: result.output,
    };
  },
  spec: ["evidence.types.positive"],
  timeout: 30_000,
  want: (entry) => ({
    code: 0,
    id: entry.id,
    output: "",
  }),
});

property({
  cases: [
    { file: "dist/index.js", forbidden: "@playwright/test" },
    { file: "dist/index.d.ts", forbidden: "@playwright/test" },
    { file: "dist/playwright.js", forbidden: "vitest" },
    { file: "dist/playwright.d.ts", forbidden: "vitest" },
  ],
  name: "preserves strict optional peer dependency isolation in built dist artifacts",
  run: (entry) => {
    const content = readFileSync(path.join(ROOT, entry.file), "utf8");
    return {
      containsForbidden: content.includes(entry.forbidden),
      file: entry.file,
    };
  },
  spec: ["evidence.dist.isolation"],
  want: (entry) => ({
    containsForbidden: false,
    file: entry.file,
  }),
});
