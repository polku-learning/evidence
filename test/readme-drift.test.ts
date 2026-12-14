import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { arb, property } from "../src/index.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const TSC = path.join(ROOT, "node_modules/.bin/tsc");
const README_PATH = path.join(ROOT, "README.md");
const PACKAGE_JSON_PATH = path.join(ROOT, "package.json");

const readmeText = fs.readFileSync(README_PATH, "utf8");

interface Snippet {
  readonly code: string;
  readonly index: number;
  readonly startLine: number;
}

const extractTsSnippets = (markdown: string): readonly Snippet[] => {
  const lines = markdown.split(/\r?\n/u);
  const snippets: Snippet[] = [];
  let inBlock = false;
  let startLine = 0;
  let buffer: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    if (!inBlock) {
      if (/^```(?:ts|typescript)\s*$/u.test(line)) {
        inBlock = true;
        startLine = i + 2;
        buffer = [];
      }
      continue;
    }
    if (/^```\s*$/u.test(line)) {
      snippets.push({
        code: `${buffer.join("\n")}\n`,
        index: snippets.length + 1,
        startLine,
      });
      inBlock = false;
      buffer = [];
      continue;
    }
    buffer.push(line);
  }
  return snippets;
};

const AMBIENT_HELPERS = `import type { Arbitrary } from "fast-check";
import type {} from "@polku/evidence";

declare global {
  function parsePositive(
    n: number
  ): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly error: string };

  interface GateSpec {
    readonly allow: boolean;
  }

  interface DemoLesson {
    readonly id: string;
    readonly supporterId: string;
  }

  interface DemoDb {
    close(): Promise<void>;
    notificationsOf(lessonId: string): Promise<readonly string[]>;
    press(lesson: DemoLesson): Promise<{ readonly ok: boolean }>;
    seed(spec: GateSpec): Promise<DemoLesson>;
  }

  const gateSpecArb: Arbitrary<GateSpec>;
  function startDb(): Promise<DemoDb>;
  function expectedOutcome(spec: GateSpec): { readonly ok: boolean };
}
`;

const typecheckSnippet = (
  snippet: Snippet
): { readonly code: number; readonly output: string } => {
  const cacheRoot = path.join(ROOT, "node_modules/.cache");
  fs.mkdirSync(cacheRoot, { recursive: true });
  const tempDir = fs.mkdtempSync(path.join(cacheRoot, "readme-drift-"));
  try {
    const snippetFile = path.join(tempDir, `snippet-${snippet.index}.ts`);
    const ambientFile = path.join(tempDir, "ambient.d.ts");
    const tsconfigFile = path.join(tempDir, "tsconfig.json");

    fs.writeFileSync(snippetFile, snippet.code, "utf8");
    fs.writeFileSync(ambientFile, AMBIENT_HELPERS, "utf8");
    fs.writeFileSync(
      tsconfigFile,
      JSON.stringify(
        {
          compilerOptions: {
            allowImportingTsExtensions: true,
            exactOptionalPropertyTypes: true,
            lib: ["es2023", "dom"],
            module: "es2022",
            moduleResolution: "bundler",
            noEmit: true,
            noImplicitReturns: true,
            noUncheckedIndexedAccess: true,
            noUnusedLocals: true,
            paths: {
              "@polku/evidence": [path.join(ROOT, "src/index.ts")],
              "@polku/evidence/harness": [path.join(ROOT, "src/harness.ts")],
              "@polku/evidence/playwright": [path.join(ROOT, "src/playwright.ts")],
            },
            skipLibCheck: true,
            strict: true,
            target: "es2023",
            types: ["node"],
          },
          files: [ambientFile, snippetFile],
        },
        null,
        2
      ),
      "utf8"
    );

    const res = spawnSync(
      TSC,
      [
        "-p",
        tsconfigFile,
        "--noEmit",
        "--pretty",
        "false",
        "--strict",
        "--noUnusedLocals",
      ],
      { cwd: ROOT, encoding: "utf8" }
    );
    const output = `${res.stdout ?? ""}${res.stderr ?? ""}`.trim();
    return {
      code: res.status ?? -1,
      output,
    };
  } finally {
    fs.rmSync(tempDir, { force: true, recursive: true });
  }
};

const extractExportedSymbols = (sourceText: string): readonly string[] => {
  const stripped = sourceText
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .replace(/\/\/[^\n]*/gu, "");
  const symbols = new Set<string>();

  const declPattern =
    /^export\s+(?:declare\s+)?(?:async\s+)?(?:function|const|let|var|class|enum|interface|type)\s+([A-Za-z_$][A-Za-z0-9_$]*)/gmu;
  for (const match of stripped.matchAll(declPattern)) {
    const name = match[1];
    if (name) symbols.add(name);
  }

  const listPattern = /^export\s+(?:type\s+)?\{([^}]+)\}/gmu;
  for (const match of stripped.matchAll(listPattern)) {
    const body = match[1] ?? "";
    for (const part of body.split(",")) {
      const cleaned = part.trim().replace(/^type\s+/u, "");
      if (cleaned.length === 0) continue;
      const aliasParts = cleaned.split(/\s+as\s+/u);
      const exported = (aliasParts[1] ?? aliasParts[0] ?? "").trim();
      if (exported.length > 0) symbols.add(exported);
    }
  }

  return [...symbols].sort();
};

const extractNumericConstants = (
  sourceText: string,
  names: readonly string[]
): readonly { readonly name: string; readonly value: number }[] =>
  names.map((name) => {
    const match = new RegExp(`const\\s+${name}\\s*=\\s*(\\d+)\\s*;`, "u").exec(
      sourceText
    );
    if (!match?.[1]) {
      throw new Error(`Could not find numeric constant ${name} in src/index.ts`);
    }
    return { name, value: Number(match[1]) };
  });

const asAtLeastTwo = <T>(
  items: readonly T[],
  label: string
): readonly [T, T, ...T[]] => {
  const [first, second, ...rest] = items;
  if (first === undefined || second === undefined) {
    throw new Error(`Expected at least 2 ${label}, found ${items.length}`);
  }
  return [first, second, ...rest];
};

const snippets = extractTsSnippets(readmeText);
const snippetCases = asAtLeastTwo(snippets, "TypeScript snippets in README.md");

property({
  cases: snippetCases,
  name: "typechecks every README TypeScript snippet with --strict and --noUnusedLocals",
  run: (snippet) => {
    const result = typecheckSnippet(snippet);
    return {
      diagnostics: result.output,
      exitZero: result.code === 0,
      snippet: `#${snippet.index} (README.md:L${snippet.startLine})`,
    };
  },
  spec: ["evidence.docs.snippets"],
  timeout: 30_000,
  want: (snippet) => ({
    diagnostics: "",
    exitZero: true,
    snippet: `#${snippet.index} (README.md:L${snippet.startLine})`,
  }),
});

const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, "utf8")) as {
  readonly peerDependencies?: Record<string, string>;
  readonly type?: string;
};

const peerCases = asAtLeastTwo(
  Object.entries(pkg.peerDependencies ?? {}),
  "peerDependencies in package.json"
);

property({
  cases: peerCases,
  name: "documents exact package.json peerDependency ranges and ESM module format in README.md",
  run: ([pkgName, range]) => {
    const missing: string[] = [];
    if (!readmeText.includes(pkgName)) {
      missing.push(`missing peer package "${pkgName}"`);
    }
    if (!readmeText.includes(range)) {
      missing.push(`missing exact peer range "${range}" for "${pkgName}"`);
    }
    if (pkg.type === "module" && !readmeText.includes('"type": "module"')) {
      missing.push('missing ESM "type": "module" requirement');
    }
    return {
      missing,
      peer: `${pkgName}@${range}`,
    };
  },
  spec: ["evidence.docs.manifest"],
  want: ([pkgName, range]) => ({
    missing: [],
    peer: `${pkgName}@${range}`,
  }),
});

const ENTRYPOINTS: readonly [string, string, ...string[]] = [
  "src/index.ts",
  "src/harness.ts",
  "src/playwright.ts",
];

property({
  cases: ENTRYPOINTS,
  name: "documents every exported symbol from src/index.ts, src/harness.ts, and src/playwright.ts",
  run: (relPath) => {
    const source = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    const exported = extractExportedSymbols(source);
    const missing = exported.filter((sym) => !readmeText.includes(`\`${sym}\``));
    return {
      entrypoint: relPath,
      exportedCount: exported.length,
      missing,
    };
  },
  spec: ["evidence.docs.exports"],
  want: (relPath) => {
    const source = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    const exported = extractExportedSymbols(source);
    return {
      entrypoint: relPath,
      exportedCount: exported.length,
      missing: [],
    };
  },
});

const indexSource = fs.readFileSync(path.join(ROOT, "src/index.ts"), "utf8");
const constantCases = asAtLeastTwo(
  extractNumericConstants(indexSource, [
    "MIN_DISTINCT",
    "SCENARIO_RUNS",
    "TOP_UP_BUDGET",
  ]),
  "core runner constants in src/index.ts"
);

property({
  cases: constantCases,
  name: "documents core runner constants and their exact values from src/index.ts",
  run: ({ name, value }) => {
    const exactMatch = new RegExp(`\\b${name}\\s*=\\s*${value}\\b`, "u").test(
      readmeText
    );
    return {
      constant: `${name} = ${value}`,
      documented: exactMatch,
    };
  },
  spec: ["evidence.docs.constants"],
  want: ({ name, value }) => ({
    constant: `${name} = ${value}`,
    documented: true,
  }),
});

property({
  cases: ["arb-surface", "sealing-flag"],
  name: "documents curated arb surface count/rules and strictNullChecks requirement",
  run: (check) => {
    if (check === "arb-surface") {
      const arbKeys = Object.keys(arb);
      const missing: string[] = [];
      if (!readmeText.includes(`${arbKeys.length} keys`) && !readmeText.includes(`${arbKeys.length} curated`)) {
        missing.push(`missing curated arb key count (${arbKeys.length})`);
      }
      for (const key of arbKeys) {
        if (!readmeText.includes(`\`${key}\``)) {
          missing.push(`missing arb key \`${key}\``);
        }
      }
      if (!readmeText.includes("`fc.constant`")) {
        missing.push("missing note on omitted `fc.constant`");
      }
      if (!readmeText.includes("`arb.constantFrom`")) {
        missing.push("missing note on `arb.constantFrom`");
      }
      if (!readmeText.includes("`arb.set`") || !readmeText.includes("`fc.uniqueArray`")) {
        missing.push("missing note on `arb.set` alias for `fc.uniqueArray`");
      }
      return { check, missing };
    }
    const missing: string[] = [];
    if (!readmeText.includes("strictNullChecks")) {
      missing.push("missing strictNullChecks requirement");
    }
    return { check, missing };
  },
  spec: ["evidence.docs.arb-and-sealing"],
  want: (check) => ({
    check,
    missing: [],
  }),
});
