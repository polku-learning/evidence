import { spawnSync } from "node:child_process";
import path from "node:path";

import { enterBoundary, getBoundarySignal, getController, leaveBoundary } from "../src/boundary-store.js";
import { assertEvidenceEqual, assertValidEvidence } from "../src/compare.js";
import { mintRuntimeBoundary } from "../src/harness.js";
import { arb, property, scenario } from "../src/index.js";
import type { RuntimeBoundary } from "../src/index.js";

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

scenario({
  boundary: lifecycleCheckBoundary,
  name: "aborts boundary signal before close and allocates a fresh signal on reopen",
  run: async () => {
    const state = { abortedInsideClose: false };
    let firstSignal: AbortSignal | undefined;
    const target = mintRuntimeBoundary({
      close: async () => {
        state.abortedInsideClose = firstSignal?.aborted ?? false;
      },
      kind: "signal-lifecycle",
      open: async () => ({ id: 1 }),
    });
    const ctrl = getController(target, "signal-lifecycle");
    await enterBoundary(ctrl);
    firstSignal = getBoundarySignal(ctrl);
    const abortedBeforeLeave = firstSignal.aborted;
    await leaveBoundary(ctrl);
    const abortedAfterLeave = firstSignal.aborted;
    await enterBoundary(ctrl);
    const secondSignal = getBoundarySignal(ctrl);
    const secondAborted = secondSignal.aborted;
    const distinctSignals = firstSignal !== secondSignal;
    await leaveBoundary(ctrl);
    return {
      abortedAfterLeave,
      abortedBeforeLeave,
      abortedInsideClose: state.abortedInsideClose,
      distinctSignals,
      secondAborted,
    };
  },
  spec: ["evidence.runtime.boundary-signal"],
  want: () => ({
    abortedAfterLeave: true,
    abortedBeforeLeave: false,
    abortedInsideClose: true,
    distinctSignals: true,
    secondAborted: false,
  }),
});

interface TimeoutProbeCase {
  readonly extraArgs: readonly string[];
  readonly label: string;
  readonly testName: string;
}

const SCENARIO_TIMEOUT_CASES: readonly [TimeoutProbeCase, TimeoutProbeCase, ...TimeoutProbeCase[]] = [
  {
    extraArgs: [],
    label: "arb-timeout",
    testName: "arb scenario timeout cancels before close",
  },
  {
    extraArgs: [],
    label: "arb-shrink",
    testName: "arb scenario shrink cancels before close",
  },
  {
    extraArgs: [],
    label: "cases-timeout",
    testName: "cases scenario timeout cancels before close",
  },
  {
    extraArgs: ["--testTimeout=60"],
    label: "global-timeout",
    testName: "arb scenario without explicit timeout cancels on vitest global testTimeout",
  },
  {
    extraArgs: [],
    label: "top-up-timeout",
    testName: "arb scenario top-up loop cancels before close",
  },
];

property({
  cases: SCENARIO_TIMEOUT_CASES,
  name: "cancels scenario arb, shrink, cases, global timeout, and top-up loops before boundary close",
  run: (entry) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "test/fixtures/negative/timeout-cancellation.spec.ts",
        "-t",
        entry.testName,
        ...entry.extraArgs,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    const marker = `PROBE_RESULT:${entry.label}:`;
    const markerLine = output.split("\n").find((line) => line.includes(marker));
    const parsed = markerLine
      ? (JSON.parse(markerLine.slice(markerLine.indexOf(marker) + marker.length)) as {
          postCloseCalls: number;
          totalCalls: number;
        })
      : { postCloseCalls: -1, totalCalls: -1 };
    return {
      exitZero: res.status === 0,
      hasMinDistinctError: output.includes("distinct arb inputs (minimum 20)"),
      postCloseCalls: parsed.postCloseCalls,
      ranAtLeastOnce: parsed.totalCalls > 0,
    };
  },
  spec: ["evidence.runtime.timeout-cancel-scenario"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    hasMinDistinctError: false,
    postCloseCalls: 0,
    ranAtLeastOnce: true,
  }),
});

property({
  cases: [
    {
      finishedMarker: "SYNC_ARB_FINISHED_ALL:100",
      testName: "slow synchronous arb property stops at timeout",
    },
    {
      finishedMarker: "SYNC_CASES_FINISHED_ALL:20",
      testName: "slow synchronous cases property stops at timeout",
    },
  ],
  name: "interrupts slow synchronous property arb and cases loops at options.timeout",
  run: (entry) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "test/fixtures/negative/timeout-cancellation.spec.ts",
        "-t",
        entry.testName,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    return {
      exitZero: res.status === 0,
      finishedAllIterations: output.includes(entry.finishedMarker),
      hasMinDistinctError: output.includes("distinct arb inputs (minimum 20)"),
    };
  },
  spec: ["evidence.runtime.timeout-cancel-property"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    finishedAllIterations: false,
    hasMinDistinctError: false,
  }),
});
