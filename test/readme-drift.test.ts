import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

import { arb, property } from "../src/index.js";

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

const parseDocumentedPeerRanges = (markdown: string): ReadonlyMap<string, string> => {
  const peers = new Map<string, string>();
  const peerLinePattern = /^\s*-\s+`([^`]+)`:\s+`([^`]+)`/gmu;
  for (const match of markdown.matchAll(peerLinePattern)) {
    const pkgName = match[1];
    const range = match[2];
    if (pkgName && range) {
      peers.set(pkgName, range);
    }
  }
  return peers;
};

const parseDocumentedEntrypointExports = (
  markdown: string
): ReadonlyMap<string, ReadonlySet<string>> => {
  const byEntrypoint = new Map<string, Set<string>>();
  const addSymbols = (entrypoint: string, cell: string): void => {
    let bucket = byEntrypoint.get(entrypoint);
    if (!bucket) {
      bucket = new Set<string>();
      byEntrypoint.set(entrypoint, bucket);
    }
    for (const match of cell.matchAll(/`([A-Za-z_$][A-Za-z0-9_$]*)`/gu)) {
      if (match[1]) bucket.add(match[1]);
    }
  };

  // Runtime exports table: | `@polku/evidence` | `property`, `scenario`, ... | ... |
  const tableRowPattern = /^\|\s*`(@polku\/evidence(?:\/[a-z-]+)?)`\s*\|([^|]+)\|/gmu;
  for (const match of markdown.matchAll(tableRowPattern)) {
    if (match[1] && match[2]) addSymbols(match[1], match[2]);
  }

  // Exported types list: - `@polku/evidence/harness`: `AsyncUnionBoundaryOptions`, ...
  const typesLinePattern = /^\s*-\s+`(@polku\/evidence(?:\/[a-z-]+)?)`:\s+(.+)$/gmu;
  for (const match of markdown.matchAll(typesLinePattern)) {
    if (match[1] && match[2]) addSymbols(match[1], match[2]);
  }

  return byEntrypoint;
};

const checkPeerDrift = (
  markdown: string,
  pkgName: string,
  range: string,
  moduleType: string | undefined
): readonly string[] => {
  const missing: string[] = [];
  const documentedPeers = parseDocumentedPeerRanges(markdown);
  const documentedRange = documentedPeers.get(pkgName);
  if (documentedRange === undefined) {
    missing.push(`missing peer package "${pkgName}" with range`);
  } else if (documentedRange !== range) {
    missing.push(
      `peer "${pkgName}" range mismatch: documented "${documentedRange}", expected "${range}"`
    );
  }
  if (moduleType === "module" && !markdown.includes('"type": "module"')) {
    missing.push('missing ESM "type": "module" requirement');
  }
  return missing;
};

const checkEntrypointExportsDrift = (
  markdown: string,
  specifier: string,
  exported: readonly string[]
): { readonly extra: readonly string[]; readonly missing: readonly string[] } => {
  const documented = parseDocumentedEntrypointExports(markdown).get(specifier) ?? new Set<string>();
  const exportedSet = new Set(exported);
  const missing = exported.filter((sym) => !documented.has(sym));
  const extra = [...documented].filter((sym) => !exportedSet.has(sym)).sort();
  return { extra, missing };
};

property({
  cases: peerCases,
  name: "documents exact package.json peerDependency ranges paired to each package in README.md",
  run: ([pkgName, range]) => ({
    missing: checkPeerDrift(readmeText, pkgName, range, pkg.type),
    peer: `${pkgName}@${range}`,
  }),
  spec: ["evidence.docs.manifest"],
  want: ([pkgName, range]) => ({
    missing: [],
    peer: `${pkgName}@${range}`,
  }),
});

interface EntrypointSpec {
  readonly relPath: string;
  readonly specifier: string;
}

const ENTRYPOINTS: readonly [EntrypointSpec, EntrypointSpec, ...EntrypointSpec[]] = [
  { relPath: "src/index.ts", specifier: "@polku/evidence" },
  { relPath: "src/harness.ts", specifier: "@polku/evidence/harness" },
  { relPath: "src/playwright.ts", specifier: "@polku/evidence/playwright" },
];

property({
  cases: ENTRYPOINTS,
  name: "documents every exported symbol under its exact entrypoint in README.md",
  run: ({ relPath, specifier }) => {
    const source = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    const exported = extractExportedSymbols(source);
    const { extra, missing } = checkEntrypointExportsDrift(readmeText, specifier, exported);
    return {
      entrypoint: relPath,
      exportedCount: exported.length,
      extra,
      missing,
    };
  },
  spec: ["evidence.docs.exports"],
  want: ({ relPath }) => {
    const source = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    const exported = extractExportedSymbols(source);
    return {
      entrypoint: relPath,
      exportedCount: exported.length,
      extra: [],
      missing: [],
    };
  },
});

property({
  cases: ["swapped-peer-ranges", "misattributed-export"],
  name: "rejects swapped peer ranges and exports moved to the wrong entrypoint",
  run: (mutation) => {
    if (mutation === "swapped-peer-ranges") {
      const vitestRange = pkg.peerDependencies?.vitest ?? "";
      const pwRange = pkg.peerDependencies?.["@playwright/test"] ?? "";
      const mutated = readmeText
        .replace(`\`vitest\`: \`${vitestRange}\``, `\`vitest\`: \`__SWAP_PW__\``)
        .replace(`\`@playwright/test\`: \`${pwRange}\``, `\`@playwright/test\`: \`${vitestRange}\``)
        .replace("__SWAP_PW__", pwRange);
      const vitestIssues = checkPeerDrift(mutated, "vitest", vitestRange, pkg.type);
      const pwIssues = checkPeerDrift(mutated, "@playwright/test", pwRange, pkg.type);
      return {
        detected: vitestIssues.length > 0 && pwIssues.length > 0,
        mutation,
      };
    }
    const mutated = readmeText
      .replace("`AsyncUnionBoundaryOptions`, ", "")
      .replace(
        "- `@polku/evidence/playwright`: ",
        "- `@polku/evidence/playwright`: `AsyncUnionBoundaryOptions`, "
      );
    const harnessExported = extractExportedSymbols(
      fs.readFileSync(path.join(ROOT, "src/harness.ts"), "utf8")
    );
    const pwExported = extractExportedSymbols(
      fs.readFileSync(path.join(ROOT, "src/playwright.ts"), "utf8")
    );
    const harnessDrift = checkEntrypointExportsDrift(
      mutated,
      "@polku/evidence/harness",
      harnessExported
    );
    const pwDrift = checkEntrypointExportsDrift(
      mutated,
      "@polku/evidence/playwright",
      pwExported
    );
    return {
      detected:
        harnessDrift.missing.includes("AsyncUnionBoundaryOptions") &&
        pwDrift.extra.includes("AsyncUnionBoundaryOptions"),
      mutation,
    };
  },
  spec: ["evidence.docs.drift-sensitivity"],
  want: (mutation) => ({
    detected: true,
    mutation,
  }),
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
      if (!readmeText.includes("`arb.set`") || !readmeText.includes("`fc.set`")) {
        missing.push("missing note on `arb.set` binding to `fc.set`");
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
