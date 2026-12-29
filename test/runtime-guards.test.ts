import { spawnSync } from "node:child_process";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";

import { enterBoundary, getController, leaveBoundary } from "../src/boundary-store.ts";
import { assertEvidenceEqual, assertValidEvidence } from "../src/compare.ts";
import { mintRuntimeBoundary } from "../src/harness.ts";
import { arb, property, scenario } from "../src/index.ts";
import type { RuntimeBoundary } from "../src/index.ts";

const captureMessage = (fn: () => void): string => {
  try {
    fn();
    return "";
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
};

property({
  cases: [undefined, null, true, false, "symbol", "function", {}, []],
  name: "rejects bad or empty runtime evidence with clear one-sentence guidance",
  run: (bad) => ({
    message: captureMessage(() => {
      const value = bad === "symbol" ? Symbol("s") : bad === "function" ? () => 1 : bad;
      assertValidEvidence(value, "run");
    }),
  }),
  spec: ["evidence.runtime.guard"],
  want: () => ({
    message:
      "run did not return evidence. Return a concrete value on every path; on early failure, return the failure object itself.",
  }),
});

property({
  cases: ["diff-check", "diff-check-2"],
  name: "reports all mismatched fields in structural diff",
  run: () => {
    const msg = captureMessage(() => {
      assertEvidenceEqual(
        {
          extra: "oops",
          facts: [["notification", "delivered", "usr_wrong"]],
          status: 503,
        },
        {
          facts: [["notification", "delivered", ":supporter"]],
          required: "yes",
          status: 200,
        },
        { id: 7 }
      );
    });
    return {
      hasExtra: msg.includes(".extra: extra 'oops'"),
      hasFact: msg.includes('.facts[0][2]: expected \':supporter\', received \'usr_wrong\''),
      hasInput: msg.includes("Input: { id: 7 }"),
      hasMissing: msg.includes(".required: missing (expected 'yes')"),
      hasStatus: msg.includes(".status: expected 200, received 503"),
    };
  },
  spec: ["evidence.runtime.diff"],
  want: () => ({
    hasExtra: true,
    hasFact: true,
    hasInput: true,
    hasMissing: true,
    hasStatus: true,
  }),
});

property({
  cases: ["forged-1", "forged-2"],
  name: "rejects forged RuntimeBoundary tokens",
  run: (name) => {
    const forged = { kind: "pg" } as unknown as RuntimeBoundary<"pg", number>;
    return {
      message: captureMessage(() => {
        scenario({
          boundary: forged,
          name,
          run: () => ({ ok: 1 }),
          spec: ["evidence.runtime.forged"],
          want: () => ({ ok: 1 }),
        });
      }),
    };
  },
  spec: ["evidence.runtime.forged"],
  want: (name) => ({
    message: `scenario "${name}" requires a RuntimeBoundary from mintRuntimeBoundary()`,
  }),
});

property({
  cases: [1, 2],
  name: "rejects single-value arb.constantFrom at runtime",
  run: () => {
    const call = arb.constantFrom as unknown as (v: number) => unknown;
    return {
      message: captureMessage(() => {
        call(1);
      }),
    };
  },
  spec: ["evidence.runtime.arb"],
  want: () => ({
    message: "arb.constantFrom() requires at least 2 values",
  }),
});

const lifecycleCheckBoundary = mintRuntimeBoundary({
  kind: "meta",
  open: () => ({ ready: true }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "invokes open once per active span and close once when last user leaves",
  run: async () => {
    const events: string[] = [];
    const target = mintRuntimeBoundary({
      close: async (world) => {
        events.push(`close:${world.id}`);
      },
      kind: "ephemeral",
      open: async () => {
        events.push("open");
        return { id: 1 };
      },
    });
    const ctrl = getController(target, "lifecycle");
    const w1 = await enterBoundary(ctrl);
    const w2 = await enterBoundary(ctrl);
    await leaveBoundary(ctrl);
    const afterFirstLeave = [...events];
    await leaveBoundary(ctrl);
    return {
      afterFirstLeave,
      finalEvents: events,
      sameInstance: w1 === w2,
    };
  },
  spec: ["evidence.runtime.lifecycle"],
  want: () => ({
    afterFirstLeave: ["open"],
    finalEvents: ["open", "close:1"],
    sameInstance: true,
  }),
});

property({
  cases: [1, 2],
  name: "emits fallback diff when structural keys match but prototypes differ",
  run: (n) => {
    const nullProto = Object.assign(Object.create(null) as Record<string, number>, { a: n });
    const msg = captureMessage(() => {
      assertEvidenceEqual(nullProto, { a: n });
    });
    return {
      hasDiffHeader: msg.includes("Diff:\n  $: expected"),
    };
  },
  spec: ["evidence.runtime.fallback-diff"],
  want: () => ({ hasDiffHeader: true }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "resets activeCount and skips close when leaveBoundary runs after a pending open rejects",
  run: async () => {
    let closed = 0;
    let rejectOpen: ((err: Error) => void) | undefined;
    const target = mintRuntimeBoundary({
      close: () => {
        closed += 1;
      },
      kind: "slow-fail",
      open: () =>
        new Promise<{ id: number }>((_resolve, reject) => {
          rejectOpen = reject;
        }),
    });
    const ctrl = getController(target, "timeout-race");
    const pending = enterBoundary(ctrl).catch(() => "rejected");
    await Promise.resolve();
    const leaving = leaveBoundary(ctrl);
    rejectOpen?.(new Error("boom"));
    const outcome = await pending;
    await leaving;
    return {
      activeCount: ctrl.activeCount,
      closed,
      hasOpening: ctrl.opening !== undefined,
      outcome,
    };
  },
  spec: ["evidence.runtime.timeout-cleanup"],
  want: () => ({
    activeCount: 0,
    closed: 0,
    hasOpening: false,
    outcome: "rejected",
  }),
});

property({
  cases: [
    "small arb property fails minDistinct",
    "small arb scenario fails minDistinct",
  ],
  name: "enforces minDistinct >= 20 on arb for both property and scenario",
  run: (testName) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "-t",
        testName,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    return {
      exitZero: res.status === 0,
      hasMinDistinctError: output.includes(
        "observed only 3 distinct arb inputs (minimum 20)"
      ),
    };
  },
  spec: ["evidence.runtime.min-distinct"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    hasMinDistinctError: true,
  }),
});

property({
  cases: ["run", "want"] as const,
  name: "rejects PromiseLike values in assertValidEvidence with TypeError and tolerates throwing thenables",
  run: (phase) => {
    const rejected = Promise.reject(new Error("suppressed"));
    let promiseErr: unknown;
    try {
      assertValidEvidence(rejected, phase);
    } catch (err) {
      promiseErr = err;
    }

    let thenAccess = 0;
    const throwingThenable = {
      get then() {
        thenAccess += 1;
        if (thenAccess === 1) {
          return () => {
            throw new Error("then threw");
          };
        }
        throw new Error("getter threw");
      },
    };
    let thenableErr: unknown;
    try {
      assertValidEvidence(throwingThenable, phase);
    } catch (err) {
      thenableErr = err;
    }

    return {
      promiseIsTypeError: promiseErr instanceof TypeError,
      promiseMessage: promiseErr instanceof Error ? promiseErr.message : "",
      thenableIsTypeError: thenableErr instanceof TypeError,
      thenableMessage: thenableErr instanceof Error ? thenableErr.message : "",
    };
  },
  spec: ["evidence.runtime.sync-only"],
  want: (phase) => ({
    promiseIsTypeError: true,
    promiseMessage: `${phase}() must be synchronous`,
    thenableIsTypeError: true,
    thenableMessage: `${phase}() must be synchronous`,
  }),
});

property({
  cases: [
    {
      countKey: "asyncPropertyRunCalls",
      expectedError: "TypeError: property() must be synchronous",
      testName: "async run inside property aborts shrinking and suppresses rejection",
    },
    {
      countKey: "asyncPropertyWantCalls",
      expectedError: "TypeError: want() must be synchronous",
      testName: "async want inside property throws TypeError without shrinking",
    },
    {
      countKey: "asyncScenarioWantCalls",
      expectedError: "TypeError: want() must be synchronous",
      testName: "async want inside scenario throws TypeError without shrinking",
    },
  ],
  name: "aborts shrinking, suppresses rejections, and throws TypeError for async property() and want()",
  run: (entry) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "-t",
        entry.testName,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = stripVTControlCharacters(`${res.stdout ?? ""}${res.stderr ?? ""}`);
    const countsMatch = /COUNTS:(\{[^\n]+\})/.exec(output);
    const counts = countsMatch
      ? (JSON.parse(countsMatch[1] ?? "{}") as Record<string, number>)
      : {};
    return {
      calls: counts[entry.countKey] ?? -1,
      exitZero: res.status === 0,
      hasEvidenceMismatch: output.includes("Evidence mismatch"),
      hasExpectedError: output.includes(entry.expectedError),
      hasShrunk: output.includes("Shrunk") || output.includes("Property failed after"),
      hasUnhandled:
        output.includes("Unhandled Rejection") || output.includes("Unhandled Errors"),
    };
  },
  spec: ["evidence.runtime.async-abort"],
  timeout: 30_000,
  want: () => ({
    calls: 1,
    exitZero: false,
    hasEvidenceMismatch: false,
    hasExpectedError: true,
    hasShrunk: false,
    hasUnhandled: false,
  }),
});

property({
  cases: [
    {
      countKey: "userTypeErrorCalls",
      expectedError: "TypeError: user type error",
      testName: "ordinary user TypeError inside property still shrinks",
    },
    {
      countKey: "scenarioUserTypeErrorCalls",
      expectedError: "TypeError: user scenario type error",
      testName: "ordinary user TypeError inside scenario still shrinks",
    },
  ],
  name: "preserves fast-check shrinking for ordinary user TypeError exceptions",
  run: (entry) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "-t",
        entry.testName,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = stripVTControlCharacters(`${res.stdout ?? ""}${res.stderr ?? ""}`);
    const countsMatch = /COUNTS:(\{[^\n]+\})/.exec(output);
    const counts = countsMatch
      ? (JSON.parse(countsMatch[1] ?? "{}") as Record<string, number>)
      : {};
    return {
      exitZero: res.status === 0,
      hasShrunk: output.includes("Shrunk") && output.includes("Property failed after"),
      hasUserError: output.includes(entry.expectedError),
      ranMultipleTimes: (counts[entry.countKey] ?? 0) > 1,
    };
  },
  spec: ["evidence.runtime.user-type-error-shrink"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    hasShrunk: true,
    hasUserError: true,
    ranMultipleTimes: true,
  }),
});
