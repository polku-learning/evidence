import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { beforeAll, describe } from "vitest";

import { enterBoundary, getController, leaveBoundary } from "../src/boundary-store.js";
import {
  SyncOnlyError,
  assertEvidenceEqual,
  assertSyncWantValue,
  assertValidEvidence,
  deepClone,
  prepareCase,
  stableKey,
} from "../src/compare.js";
import { mintRuntimeBoundary } from "../src/harness.js";
import type { ValidSpec } from "../src/harness.js";
import { arb, property, scenario } from "../src/index.js";
import { walk } from "../src/playwright.js";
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
  cases: [undefined, null, true, false, Symbol("s"), () => 1, {}, []],
  name: "rejects bad or empty runtime evidence with clear one-sentence guidance",
  run: (bad) => ({
    message: captureMessage(() => {
      assertValidEvidence(bad, "run");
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
  cases: [4, 16, 32],
  name: "traverses equal deep sibling subtrees in a single pass without redundant reads",
  run: (depth) => {
    let reads = 0;
    const makeTree = (mismatchValue: string, withGetter: boolean): Record<string, unknown> => {
      const sibling: Record<string, unknown> = {};
      if (withGetter) {
        Object.defineProperty(sibling, "leaf", {
          enumerable: true,
          get: () => {
            reads += 1;
            return "same";
          },
        });
      } else {
        sibling.leaf = "same";
      }
      let node: Record<string, unknown> = { sibling, mismatch: mismatchValue };
      for (let i = 0; i < depth; i += 1) {
        node = { child: node, level: i };
      }
      return node;
    };

    const msg = captureMessage(() => {
      assertEvidenceEqual(makeTree("actual", true), makeTree("expected", false));
    });
    return {
      hasMismatch: msg.includes(".mismatch: expected 'expected', received 'actual'"),
      reads,
      withinLimit: reads <= 2,
    };
  },
  spec: ["evidence.runtime.diff.single-pass"],
  want: () => ({
    hasMismatch: true,
    reads: 1,
    withinLimit: true,
  }),
});

property({
  cases: ["edge-1", "edge-2"],
  name: "handles -0/+0, NaN, Date, Map, and Set accurately in structural diffs",
  run: () => {
    const msg = captureMessage(() => {
      assertEvidenceEqual(
        {
          diffDate: new Date("2026-01-02T00:00:00.000Z"),
          diffMap: new Map([["k", 2]]),
          diffSet: new Set(["b"]),
          nan: Number.NaN,
          sameDate: new Date("2026-01-01T00:00:00.000Z"),
          sameMap: new Map([["k", 1]]),
          sameSet: new Set(["a"]),
          zero: -0,
        },
        {
          diffDate: new Date("2026-01-01T00:00:00.000Z"),
          diffMap: new Map([["k", 1]]),
          diffSet: new Set(["a"]),
          nan: Number.NaN,
          sameDate: new Date("2026-01-01T00:00:00.000Z"),
          sameMap: new Map([["k", 1]]),
          sameSet: new Set(["a"]),
          zero: +0,
        }
      );
    });
    return {
      hasDiffDate: msg.includes(".diffDate: expected"),
      hasDiffMap: msg.includes(".diffMap: expected"),
      hasDiffSet: msg.includes(".diffSet: expected"),
      hasZeroDiff: msg.includes(".zero: expected 0, received -0"),
      omitsNan: !msg.includes(".nan:"),
      omitsSameDate: !msg.includes(".sameDate:"),
      omitsSameMap: !msg.includes(".sameMap:"),
      omitsSameSet: !msg.includes(".sameSet:"),
    };
  },
  spec: ["evidence.runtime.diff.edge-cases"],
  want: () => ({
    hasDiffDate: true,
    hasDiffMap: true,
    hasDiffSet: true,
    hasZeroDiff: true,
    omitsNan: true,
    omitsSameDate: true,
    omitsSameMap: true,
    omitsSameSet: true,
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
    const l1 = enterBoundary(ctrl);
    const l2 = enterBoundary(ctrl);
    const w1 = await l1.ready;
    const w2 = await l2.ready;
    await leaveBoundary(ctrl, l1);
    const afterFirstLeave = [...events];
    await leaveBoundary(ctrl, l2);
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
    const nestedNullProto = {
      nested: Object.assign(Object.create(null) as Record<string, number>, { a: n }),
    };
    const nestedMsg = captureMessage(() => {
      assertEvidenceEqual(nestedNullProto, { nested: { a: n } });
    });
    return {
      hasDiffHeader: msg.includes("Diff:\n  $: expected"),
      hasNestedDiffHeader: nestedMsg.includes("Diff:\n  $: expected"),
      omitsNestedFieldDiff: !nestedMsg.includes(".nested"),
    };
  },
  spec: ["evidence.runtime.fallback-diff"],
  want: () => ({
    hasDiffHeader: true,
    hasNestedDiffHeader: true,
    omitsNestedFieldDiff: true,
  }),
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
    const lease = enterBoundary(ctrl);
    const pending = lease.ready.catch(() => "rejected");
    await Promise.resolve();
    const leaving = leaveBoundary(ctrl, lease);
    rejectOpen?.(new Error("boom"));
    const outcome = await pending;
    await leaving;
    return {
      activeCount: ctrl.span?.activeCount ?? 0,
      closed,
      hasOpening: ctrl.span !== undefined,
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

scenario({
  boundary: lifecycleCheckBoundary,
  name: "isolates stale startup rejection from a newer span and closes world 2",
  run: async () => {
    const closedIds: number[] = [];
    let openCount = 0;
    let rejectFirst: ((err: Error) => void) | undefined;
    const target = mintRuntimeBoundary({
      close: (world: { readonly id: number }) => {
        closedIds.push(world.id);
      },
      kind: "stale-rejection-race",
      open: () => {
        openCount += 1;
        const id = openCount;
        if (id === 1) {
          return new Promise<{ readonly id: number }>((_resolve, reject) => {
            rejectFirst = reject;
          });
        }
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "stale-rejection-race");
    const lease1 = enterBoundary(ctrl);
    const pending1 = lease1.ready.catch(() => "rejected-1");
    await Promise.resolve();
    const leaving1 = leaveBoundary(ctrl, lease1);

    const lease2 = enterBoundary(ctrl);
    const world2 = await lease2.ready;
    rejectFirst?.(new Error("late rejection"));
    const outcome1 = await pending1;
    await leaving1;

    const midActiveCount = ctrl.span?.activeCount ?? 0;
    const midSameSpan = ctrl.span === lease2.span;
    await leaveBoundary(ctrl, lease2);

    return {
      closedIds,
      finalActiveCount: ctrl.span?.activeCount ?? 0,
      midActiveCount,
      midSameSpan,
      outcome1,
      world2Id: world2.id,
    };
  },
  spec: ["evidence.runtime.stale-rejection-race"],
  want: () => ({
    closedIds: [2],
    finalActiveCount: 0,
    midActiveCount: 1,
    midSameSpan: true,
    outcome1: "rejected-1",
    world2Id: 2,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "skips open for a queued span abandoned before opening starts and frees the next span",
  run: async () => {
    const events: string[] = [];
    let openCount = 0;
    let resolveCloseA: (() => void) | undefined;
    const target = mintRuntimeBoundary({
      close: (world: { readonly id: number }) => {
        events.push(`close:end:${world.id}`);
        if (world.id === 1) {
          return new Promise<void>((resolve) => {
            resolveCloseA = resolve;
          });
        }
        return undefined;
      },
      kind: "abandoned-queued-span",
      open: () => {
        openCount += 1;
        const id = openCount;
        events.push(`open:start:${id}`);
        return { id };
      },
    });
    const ctrl = getController(target, "abandoned-queued-span");
    const leaseA = enterBoundary(ctrl);
    await leaseA.ready;
    const leavingA = leaveBoundary(ctrl, leaseA);
    await Promise.resolve();
    events.push("close:start:1");
    const leaseB = enterBoundary(ctrl);
    await Promise.resolve();
    await leaveBoundary(ctrl, leaseB);
    const leaseC = enterBoundary(ctrl);
    resolveCloseA?.();
    const worldC = await leaseC.ready;
    await leavingA;
    await leaveBoundary(ctrl, leaseC);
    return { events, openCount, worldCId: worldC.id };
  },
  spec: ["evidence.runtime.abandoned-queued-span"],
  want: () => ({
    events: ["open:start:1", "close:start:1", "close:end:1", "open:start:2", "close:end:2"],
    openCount: 2,
    worldCId: 2,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "keeps abandoned queued span idle and opens next active span after preceding close ends",
  run: async () => {
    const events: string[] = [];
    let resolveCloseA: (() => void) | undefined;
    let markCloseAStarted: (() => void) | undefined;
    let openCount = 0;
    const closeAStarted = new Promise<void>((resolve) => {
      markCloseAStarted = resolve;
    });
    const target = mintRuntimeBoundary({
      close: async (world) => {
        events.push(`close:start:${world.id}`);
        if (world.id === 1) {
          markCloseAStarted?.();
          await new Promise<void>((resolve) => {
            resolveCloseA = resolve;
          });
        }
        events.push(`close:end:${world.id}`);
      },
      kind: "abandoned-queued-span-issue-45",
      open: (signal) => {
        openCount += 1;
        const id = openCount;
        events.push(`open:start:${id}:${signal.aborted ? "aborted" : "active"}`);
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "abandoned-queued-span-issue-45");
    const leaseA = enterBoundary(ctrl);
    await leaseA.ready;
    const leavingA = leaveBoundary(ctrl, leaseA);
    await closeAStarted;
    const leaseB = enterBoundary(ctrl);
    events.push("B:enter");
    await leaveBoundary(ctrl, leaseB);
    events.push("B:leave");
    const leaseC = enterBoundary(ctrl);
    events.push("C:enter");
    resolveCloseA?.();
    await leavingA;
    await leaseB.ready;
    const worldC = await leaseC.ready;
    await leaveBoundary(ctrl, leaseC);
    return { events, openCount, worldCId: worldC.id };
  },
  spec: ["evidence.runtime.abandoned-queued-span-issue-45"],
  want: () => ({
    events: [
      "open:start:1:active",
      "close:start:1",
      "B:enter",
      "B:leave",
      "C:enter",
      "close:end:1",
      "open:start:2:active",
      "close:start:2",
      "close:end:2",
    ],
    openCount: 2,
    worldCId: 2,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "closes a timed-out span that eventually resolves without affecting the newer span",
  run: async () => {
    const closedIds: number[] = [];
    let openCount = 0;
    let resolveFirst: ((world: { readonly id: number }) => void) | undefined;
    const target = mintRuntimeBoundary({
      close: (world: { readonly id: number }) => {
        closedIds.push(world.id);
      },
      kind: "late-resolve-race",
      open: () => {
        openCount += 1;
        const id = openCount;
        if (id === 1) {
          return new Promise<{ readonly id: number }>((resolve) => {
            resolveFirst = resolve;
          });
        }
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "late-resolve-race");
    const lease1 = enterBoundary(ctrl);
    await Promise.resolve();
    const leaving1 = leaveBoundary(ctrl, lease1);

    const lease2 = enterBoundary(ctrl);
    await lease2.ready;
    resolveFirst?.({ id: 1 });
    await leaving1;

    const midActiveCount = ctrl.span?.activeCount ?? 0;
    const midSameSpan = ctrl.span === lease2.span;
    await leaveBoundary(ctrl, lease2);

    return {
      closedIds,
      finalActiveCount: ctrl.span?.activeCount ?? 0,
      midActiveCount,
      midSameSpan,
    };
  },
  spec: ["evidence.runtime.late-resolve-race"],
  want: () => ({
    closedIds: [1, 2],
    finalActiveCount: 0,
    midActiveCount: 1,
    midSameSpan: true,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "releases each lease once when two callers share a span and one leaves before open rejects",
  run: async () => {
    const closedIds: number[] = [];
    let openCount = 0;
    let rejectFirst: ((err: Error) => void) | undefined;
    const target = mintRuntimeBoundary({
      close: (world: { readonly id: number }) => {
        closedIds.push(world.id);
      },
      kind: "shared-span-reject",
      open: () => {
        openCount += 1;
        const id = openCount;
        if (id === 1) {
          return new Promise<{ readonly id: number }>((_resolve, reject) => {
            rejectFirst = reject;
          });
        }
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "shared-span-reject");
    const lease1 = enterBoundary(ctrl);
    const lease2 = enterBoundary(ctrl);
    const pending1 = lease1.ready.catch(() => "rejected-1");
    const pending2 = lease2.ready.catch(() => "rejected-2");
    await Promise.resolve();

    await leaveBoundary(ctrl, lease1);
    const afterEarlyLeaveCount = lease1.span.activeCount;

    rejectFirst?.(new Error("shared startup failed"));
    const [outcome1, outcome2] = await Promise.all([pending1, pending2]);
    const span1FinalCount = lease1.span.activeCount;

    const lease3 = enterBoundary(ctrl);
    await lease3.ready;

    await leaveBoundary(ctrl, lease1);
    await leaveBoundary(ctrl, lease2);
    const duringSpan2Count = ctrl.span?.activeCount ?? 0;

    await leaveBoundary(ctrl, lease3);
    return {
      afterEarlyLeaveCount,
      closedIds,
      duringSpan2Count,
      finalActiveCount: ctrl.span?.activeCount ?? 0,
      outcome1,
      outcome2,
      span1FinalCount,
    };
  },
  spec: ["evidence.runtime.shared-span-reject"],
  want: () => ({
    afterEarlyLeaveCount: 1,
    closedIds: [2],
    duringSpan2Count: 1,
    finalActiveCount: 0,
    outcome1: "rejected-1",
    outcome2: "rejected-2",
    span1FinalCount: 0,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "keeps activeCount at 1 and closes world 2 across 2-describe Vitest timeout race",
  run: async () => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const reportDir = path.join(root, "test-results", "timeout-race");
    mkdirSync(reportDir, { recursive: true });
    const reportFile = path.join(reportDir, "report.json");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "--hookTimeout",
        "200",
        "--reporter=verbose",
        "--reporter=json",
        `--outputFile=${reportFile}`,
        "test/fixtures/negative/boundary-timeout-race.spec.ts",
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = `${res.stdout ?? ""}${res.stderr ?? ""}`;
    const match = /BOUNDARY_RACE_RESULT=(\{[^\n]+\})/.exec(output);
    const parsed = match?.[1]
      ? (JSON.parse(match[1]) as {
          readonly activeCountAfter: number;
          readonly activeCountBefore: number;
          readonly closedIds: readonly number[];
          readonly finalActiveCount: number;
        })
      : {
          activeCountAfter: -1,
          activeCountBefore: -1,
          closedIds: [] as readonly number[],
          finalActiveCount: -1,
        };
    let suite2Passed = false;
    try {
      const report = JSON.parse(readFileSync(reportFile, "utf8")) as {
        readonly testResults: readonly {
          readonly assertionResults: readonly {
            readonly fullName: string;
            readonly status: string;
          }[];
        }[];
      };
      for (const file of report.testResults) {
        for (const assertion of file.assertionResults) {
          if (assertion.fullName.endsWith("second suite stays isolated when first open rejects mid-run")) {
            suite2Passed = assertion.status === "passed";
          }
        }
      }
    } catch {
      suite2Passed = false;
    }
    rmSync(reportDir, { force: true, recursive: true });
    return {
      activeCountAfter: parsed.activeCountAfter,
      activeCountBefore: parsed.activeCountBefore,
      closedIds: parsed.closedIds,
      finalActiveCount: parsed.finalActiveCount,
      suite2Passed,
    };
  },
  spec: ["evidence.runtime.vitest-timeout-race"],
  timeout: 30_000,
  want: () => ({
    activeCountAfter: 1,
    activeCountBefore: 1,
    closedIds: [2],
    finalActiveCount: 0,
    suite2Passed: true,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "uses Vitest hookTimeout instead of scenario timeout for shared boundary afterAll teardown",
  run: async () => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/boundary-teardown/vitest.fixture.config.ts",
        "--reporter=verbose",
      ],
      { cwd: root, encoding: "utf8" }
    );
    const stdout = res.stdout ?? "";
    const output = `${stdout}${res.stderr ?? ""}`;
    const events = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("BOUNDARY_EVENT:"))
      .map((line) => line.slice("BOUNDARY_EVENT:".length));
    return {
      events,
      exitZero: res.status === 0,
      firstPassed: output.includes("first scenario with tight timeout passes"),
      hasHookTimeoutError: output.includes("HookTimeoutError"),
      secondPassed: output.includes("second scenario with longer timeout passes"),
    };
  },
  spec: ["evidence.runtime.shared-boundary-hook-timeout"],
  timeout: 30_000,
  want: () => ({
    events: ["open:1", "close:1"],
    exitZero: true,
    firstPassed: true,
    hasHookTimeoutError: false,
    secondPassed: true,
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
    const lease1 = enterBoundary(ctrl);
    await lease1.ready;
    firstSignal = lease1.signal;
    const abortedBeforeLeave = firstSignal.aborted;
    await leaveBoundary(ctrl, lease1);
    const abortedAfterLeave = firstSignal.aborted;
    const lease2 = enterBoundary(ctrl);
    await lease2.ready;
    const secondSignal = lease2.signal;
    const secondAborted = secondSignal.aborted;
    const distinctSignals = firstSignal !== secondSignal;
    await leaveBoundary(ctrl, lease2);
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

scenario({
  boundary: lifecycleCheckBoundary,
  name: "aborts released lease signal without aborting sibling lease until final teardown",
  run: async () => {
    const state = { lease2AbortedInsideClose: false, spanAbortedInsideClose: false };
    let lease2Ref: ReturnType<typeof enterBoundary> | undefined;
    const target = mintRuntimeBoundary({
      close: async () => {
        state.lease2AbortedInsideClose = lease2Ref?.signal.aborted ?? false;
        state.spanAbortedInsideClose = lease2Ref?.span.abortController.signal.aborted ?? false;
      },
      kind: "shared-signal-lifecycle",
      open: async () => ({ id: 1 }),
    });
    const ctrl = getController(target, "shared-signal-lifecycle");
    const lease1 = enterBoundary(ctrl);
    const lease2 = enterBoundary(ctrl);
    lease2Ref = lease2;
    await Promise.all([lease1.ready, lease2.ready]);
    await leaveBoundary(ctrl, lease1);
    const lease1AbortedAfterFirstLeave = lease1.signal.aborted;
    const lease2AbortedAfterFirstLeave = lease2.signal.aborted;
    const spanAbortedAfterFirstLeave = lease2.span.abortController.signal.aborted;
    await leaveBoundary(ctrl, lease2);
    return {
      lease1AbortedAfterFirstLeave,
      lease2AbortedAfterFirstLeave,
      lease2AbortedAfterSecondLeave: lease2.signal.aborted,
      lease2AbortedInsideClose: state.lease2AbortedInsideClose,
      spanAbortedAfterFirstLeave,
      spanAbortedInsideClose: state.spanAbortedInsideClose,
    };
  },
  spec: ["evidence.runtime.boundary-signal"],
  want: () => ({
    lease1AbortedAfterFirstLeave: true,
    lease2AbortedAfterFirstLeave: false,
    lease2AbortedAfterSecondLeave: true,
    lease2AbortedInsideClose: true,
    spanAbortedAfterFirstLeave: false,
    spanAbortedInsideClose: true,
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
      expectedCloseCalls: 1,
      label: "slow-open-timeout",
      testName: "slow open exceeding timeout does not open orphan span",
    },
    {
      expectedCloseCalls: 0,
      label: "slow-open-reject-timeout",
      testName: "slow rejecting open exceeding timeout finishes without unhandled rejection",
    },
  ],
  name: "does not open orphan spans or emit unhandled rejections when scenario times out during pending open",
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
    const marker = `PROBE_RESULT:${entry.label}:`;
    const markerLine = output.split("\n").find((line) => line.includes(marker));
    const parsed = markerLine
      ? (JSON.parse(markerLine.slice(markerLine.indexOf(marker) + marker.length)) as {
          closeCalls: number;
          openCalls: number;
          runCalls: number;
        })
      : { closeCalls: -1, openCalls: -1, runCalls: -1 };
    return {
      closeCalls: parsed.closeCalls,
      exitZero: res.status === 0,
      hasUnhandledRejection:
        output.includes("Unhandled Rejection") || output.includes("Unhandled Errors"),
      openCalls: parsed.openCalls,
      runCalls: parsed.runCalls,
    };
  },
  spec: ["evidence.runtime.timeout-open-orphan"],
  timeout: 30_000,
  want: (entry) => ({
    closeCalls: entry.expectedCloseCalls,
    exitZero: false,
    hasUnhandledRejection: false,
    openCalls: 1,
    runCalls: 0,
  }),
});

interface SyncTimeoutProbeCase {
  readonly finishedMarker: string;
  readonly label: string;
  readonly testName: string;
  readonly totalIterations: number;
}

const runSyncTimeoutProbe = (entry: SyncTimeoutProbeCase) => {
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
  const marker = `PROBE_RESULT:${entry.label}:`;
  const markerLine = output.split("\n").find((line) => line.includes(marker));
  const parsed = markerLine
    ? (JSON.parse(markerLine.slice(markerLine.indexOf(marker) + marker.length)) as { calls: number })
    : { calls: -1 };
  const spawnError = res.error !== undefined || res.status === null;
  const exitCode = res.status ?? -1;
  const started = parsed.calls > 0;
  const stoppedEarly = parsed.calls > 0 && parsed.calls < entry.totalIterations;
  const hasTimeoutError = /Test timed out|Time limit|interrupt/iu.test(output);
  const finishedAllIterations = output.includes(entry.finishedMarker);
  const hasMinDistinctError = output.includes("distinct arb inputs (minimum 20)");
  const matchedTimeoutGuard =
    !spawnError &&
    exitCode === 1 &&
    started &&
    stoppedEarly &&
    hasTimeoutError &&
    !finishedAllIterations &&
    !hasMinDistinctError;
  return {
    exitCode,
    finishedAllIterations,
    hasMinDistinctError,
    hasTimeoutError,
    matchedTimeoutGuard,
    spawnError,
    started,
    stoppedEarly,
  };
};

property({
  cases: [
    {
      finishedMarker: "SYNC_ARB_FINISHED_ALL:100",
      label: "sync-arb",
      testName: "slow synchronous arb property stops at timeout",
      totalIterations: 100,
    },
    {
      finishedMarker: "SYNC_CASES_FINISHED_ALL:20",
      label: "sync-cases",
      testName: "slow synchronous cases property stops at timeout",
      totalIterations: 20,
    },
  ],
  name: "interrupts slow synchronous property arb and cases loops at options.timeout",
  run: (entry) => runSyncTimeoutProbe(entry),
  spec: ["evidence.runtime.timeout-cancel-property"],
  timeout: 30_000,
  want: () => ({
    exitCode: 1,
    finishedAllIterations: false,
    hasMinDistinctError: false,
    hasTimeoutError: true,
    matchedTimeoutGuard: true,
    spawnError: false,
    started: true,
    stoppedEarly: true,
  }),
});

property({
  cases: [
    {
      finishedMarker: "SYNC_UNRELATED_NEVER",
      label: "sync-unrelated-error",
      testName: "sync property throwing unrelated error before timeout",
      totalIterations: 4,
    },
    {
      finishedMarker: "SYNC_CASES_FINISHED_ALL:20",
      label: "sync-cases",
      testName: "slow synchronous cases property stops at timeout",
      totalIterations: 20,
    },
  ],
  name: "rejects unrelated fixture exceptions in the synchronous timeout regression guard",
  run: (entry) => {
    const out = runSyncTimeoutProbe(entry);
    return {
      hasTimeoutError: out.hasTimeoutError,
      label: entry.label,
      matchedTimeoutGuard: out.matchedTimeoutGuard,
      started: out.started,
    };
  },
  spec: ["evidence.runtime.timeout-cancel-property.sensitivity"],
  timeout: 30_000,
  want: (entry) => ({
    hasTimeoutError: entry.label === "sync-cases",
    label: entry.label,
    matchedTimeoutGuard: entry.label === "sync-cases",
    started: true,
  }),
});

property({
  cases: [
    {
      expectExitZero: false,
      expectWriteAfterClose: false,
      expectWriteOk: false,
      label: "inflight-read-then-write",
      testName: "timed out async scenario aborts run signal before post-close write",
    },
    {
      expectExitZero: false,
      expectWriteAfterClose: false,
      expectWriteOk: false,
      label: "inflight-world-signal",
      testName: "timed out async scenario aborts boundary signal before close so abandoned write is blocked",
    },
    {
      expectExitZero: true,
      expectWriteAfterClose: false,
      expectWriteOk: true,
      label: "inflight-control-success",
      testName: "normal async scenario completes read and write before close",
    },
  ],
  name: "cooperatively prevents post-close writes from timed-out async scenario continuations while preserving normal control",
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
    const marker = `PROBE_RESULT:${entry.label}:`;
    const markerLine = output.split("\n").find((line) => line.includes(marker));
    const parsed = markerLine
      ? (JSON.parse(markerLine.slice(markerLine.indexOf(marker) + marker.length)) as {
          events: string[];
          signalAbortedOnResume?: boolean;
        })
      : { events: [] };
    return {
      exitZero: res.status === 0,
      hasClose: parsed.events.includes("close"),
      hasReadStart: parsed.events.includes("read:start"),
      hasWriteAfterClose: parsed.events.includes("write:after-close"),
      hasWriteOk: parsed.events.includes("write:ok"),
      label: entry.label,
    };
  },
  spec: ["evidence.runtime.inflight-cancel"],
  timeout: 30_000,
  want: (entry) => ({
    exitZero: entry.expectExitZero,
    hasClose: true,
    hasReadStart: true,
    hasWriteAfterClose: entry.expectWriteAfterClose,
    hasWriteOk: entry.expectWriteOk,
    label: entry.label,
  }),
});

property({
  cases: ["same-realm", "foreign-realm"],
  name: "rejects empty plain objects across realms while accepting populated records",
  run: (realm) => {
    const ctx = vm.createContext({});
    const emptyObj = realm === "foreign-realm" ? vm.runInContext("({})", ctx) : {};
    const populatedRun = realm === "foreign-realm" ? vm.runInContext("({ ok: 1 })", ctx) : { ok: 1 };
    const populatedWant = realm === "foreign-realm" ? vm.runInContext("({ ok: 1 })", ctx) : { ok: 1 };
    let emptyRunRejected = false;
    let emptyWantRejected = false;
    try {
      assertEvidenceEqual(emptyObj, populatedWant);
    } catch {
      emptyRunRejected = true;
    }
    try {
      assertEvidenceEqual(populatedRun, emptyObj);
    } catch {
      emptyWantRejected = true;
    }
    let populatedAccepted = false;
    try {
      assertEvidenceEqual(populatedRun, populatedWant);
      populatedAccepted = true;
    } catch {
      populatedAccepted = false;
    }
    return {
      emptyRunRejected,
      emptyWantRejected,
      populatedAccepted,
      realm,
    };
  },
  spec: ["evidence.runtime.cross-realm-empty"],
  want: (realm) => ({
    emptyRunRejected: true,
    emptyWantRejected: true,
    populatedAccepted: true,
    realm,
  }),
});

property({
  cases: ["string", "number", "null", "object"],
  name: "rejects non-function close values immediately in mintRuntimeBoundary",
  run: (badKind) => {
    const badClose =
      badKind === "string"
        ? "close-me"
        : badKind === "number"
          ? 42
          : badKind === "null"
            ? null
            : {};
    let errorName = "";
    let errorMessage = "";
    try {
      mintRuntimeBoundary({
        close: badClose as unknown as () => void,
        kind: "bad-close",
        open: () => ({ ok: 1 }),
      });
    } catch (err) {
      errorName = err instanceof Error ? err.name : "";
      errorMessage = err instanceof Error ? err.message : String(err);
    }
    return { errorMessage, errorName };
  },
  spec: ["evidence.runtime.close-validation"],
  want: () => ({
    errorMessage: "mintRuntimeBoundary() requires close to be a function when provided",
    errorName: "TypeError",
  }),
});

property({
  cases: ["omitted", "undefined"],
  name: "accepts omitted or undefined close in mintRuntimeBoundary",
  run: (mode) => {
    const token =
      mode === "omitted"
        ? mintRuntimeBoundary({ kind: "no-close", open: () => ({ ok: 1 }) })
        : mintRuntimeBoundary({
            close: undefined,
            kind: "undef-close",
            open: () => ({ ok: 1 }),
          } as unknown as Parameters<typeof mintRuntimeBoundary>[0]);
    return { kind: token.kind };
  },
  spec: ["evidence.runtime.close-optional"],
  want: (mode) => ({
    kind: mode === "omitted" ? "no-close" : "undef-close",
  }),
});

interface FilteredBoundaryCase {
  readonly expectedEvents: readonly string[];
  readonly expectedExitZero: boolean;
  readonly filter: string;
}

const FILTERED_BOUNDARY_CASES: readonly [
  FilteredBoundaryCase,
  FilteredBoundaryCase,
  ...FilteredBoundaryCase[],
] = [
  {
    expectedEvents: [],
    expectedExitZero: true,
    filter: "pure property test",
  },
  {
    expectedEvents: ["openA:1", "closeA:1"],
    expectedExitZero: true,
    filter: "scenario A1",
  },
  {
    expectedEvents: ["openA:1", "closeA:1"],
    expectedExitZero: true,
    filter: "scenario A",
  },
  {
    expectedEvents: ["openB:1", "closeB:1"],
    expectedExitZero: true,
    filter: "scenario B1",
  },
  {
    expectedEvents: ["openFail:1", "openFail:2", "closeFail:1"],
    expectedExitZero: false,
    filter: "failing open",
  },
];

property({
  cases: FILTERED_BOUNDARY_CASES,
  name: "opens and closes boundaries lazily only for executed scenarios in filtered Vitest runs",
  run: (entry) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/filtered-boundary/vitest.fixture.config.ts",
        "-t",
        entry.filter,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const stdout = res.stdout ?? "";
    const events = stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("BOUNDARY_EVENT:"))
      .map((line) => line.slice("BOUNDARY_EVENT:".length));
    return {
      events,
      exitZero: res.status === 0,
      filter: entry.filter,
    };
  },
  spec: ["evidence.runtime.lazy-boundary"],
  timeout: 30_000,
  want: (entry) => ({
    events: entry.expectedEvents,
    exitZero: entry.expectedExitZero,
    filter: entry.filter,
  }),
});

property({
  cases: [
    "bounded arb scenario shrinks counterexample on seed 397",
    "bounded arb property shrinks counterexample on seed 397",
  ],
  name: "shrinks bounded arb failures inside fc.check and replays deterministically on seed 397",
  run: (testName) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const runOnce = () => {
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
      return {
        exitZero: res.status === 0,
        output: `${res.stdout ?? ""}${res.stderr ?? ""}`,
      };
    };
    const first = runOnce();
    const second = runOnce();
    const firstPath = first.output.match(/path: "([^"]+)"/)?.[1] ?? "";
    const secondPath = second.output.match(/path: "([^"]+)"/)?.[1] ?? "";
    return {
      exitZero: first.exitZero || second.exitZero,
      hasCounterexample40: first.output.includes("Counterexample: [40]"),
      hasInput40: first.output.includes("Input: 40"),
      hasPath: firstPath.length > 0,
      hasSeed397: first.output.includes("seed: 397"),
      sameReplayPath: firstPath.length > 0 && firstPath === secondPath,
    };
  },
  spec: ["evidence.runtime.shrink-replay"],
  timeout: 60_000,
  want: () => ({
    exitZero: false,
    hasCounterexample40: true,
    hasInput40: true,
    hasPath: true,
    hasSeed397: true,
    sameReplayPath: true,
  }),
});

property({
  cases: [1, 2],
  name: "diffs unequal cyclic plain objects and cyclic arrays without stack overflow",
  run: (n) => {
    const actualObj: Record<string, unknown> = { value: n };
    actualObj.self = actualObj;
    const expectedObj: Record<string, unknown> = { value: n + 1 };
    expectedObj.self = expectedObj;

    const objMsg = captureMessage(() => {
      assertEvidenceEqual(actualObj, expectedObj);
    });

    const actualArr: unknown[] = [n];
    actualArr.push(actualArr);
    const expectedArr: unknown[] = [n + 1];
    expectedArr.push(expectedArr);

    const arrMsg = captureMessage(() => {
      assertEvidenceEqual(actualArr, expectedArr);
    });

    const oneCycle: Record<string, unknown> = { tag: n };
    oneCycle.next = oneCycle;
    const twoCycleA: Record<string, unknown> = { tag: n };
    const twoCycleB: Record<string, unknown> = { tag: n + 1 };
    twoCycleA.next = twoCycleB;
    twoCycleB.next = twoCycleA;

    const periodMsg = captureMessage(() => {
      assertEvidenceEqual(oneCycle, twoCycleA);
    });

    const equalActual: Record<string, unknown> = { value: n };
    equalActual.self = equalActual;
    const equalExpected: Record<string, unknown> = { value: n };
    equalExpected.self = equalExpected;
    const equalMsg = captureMessage(() => {
      assertEvidenceEqual(equalActual, equalExpected);
    });

    return {
      arrHasCircular: arrMsg.includes("  $[1]: [Circular]"),
      arrHasValueDiff: arrMsg.includes(`  $[0]: expected ${n + 1}, received ${n}`),
      equalPasses: equalMsg === "",
      objHasCircular: objMsg.includes("  .self: [Circular]"),
      objHasValueDiff: objMsg.includes(`  .value: expected ${n + 1}, received ${n}`),
      periodHasCircular: periodMsg.includes("  .next.next: [Circular]"),
    };
  },
  spec: ["evidence.runtime.cyclic-diff"],
  want: () => ({
    arrHasCircular: true,
    arrHasValueDiff: true,
    equalPasses: true,
    objHasCircular: true,
    objHasValueDiff: true,
    periodHasCircular: true,
  }),
});

property({
  cases: [1, 2],
  name: "reports diffs at every path for shared non-cyclic references (DAGs)",
  run: (n) => {
    const sharedActual = { x: n };
    const sharedExpected = { x: n + 1 };
    const msg = captureMessage(() => {
      assertEvidenceEqual(
        { left: sharedActual, right: sharedActual },
        { left: sharedExpected, right: sharedExpected }
      );
    });
    return {
      hasCircular: msg.includes("[Circular]"),
      hasLeftDiff: msg.includes(`  .left.x: expected ${n + 1}, received ${n}`),
      hasRightDiff: msg.includes(`  .right.x: expected ${n + 1}, received ${n}`),
    };
  },
  spec: ["evidence.runtime.dag-diff"],
  want: () => ({
    hasCircular: false,
    hasLeftDiff: true,
    hasRightDiff: true,
  }),
});

property({
  cases: [25, 42],
  name: "preserves distinct stableKey values for strings over 10000 chars and arrays over 100 items",
  run: (count) => {
    const prefix = "a".repeat(10_000);
    const stringKeys = new Set(
      Array.from({ length: count }, (_, i) => stableKey(`${prefix}${i}`))
    );
    const arrayPrefix = Array.from({ length: 100 }, () => 0);
    const arrayKeys = new Set(
      Array.from({ length: count }, (_, i) => stableKey([...arrayPrefix, i]))
    );
    return {
      distinctArrays: arrayKeys.size,
      distinctStrings: stringKeys.size,
    };
  },
  spec: ["evidence.runtime.stable-key"],
  want: (count) => ({
    distinctArrays: count,
    distinctStrings: count,
  }),
});

property({
  arb: arb.integer({ max: 1000, min: 0 }).map((n) => ({
    items: [...Array.from({ length: 100 }, () => 0), n],
    text: `${"x".repeat(10_000)}${n}`,
  })),
  name: "passes MIN_DISTINCT when arb generates long strings and long arrays with shared prefixes",
  run: (input) => ({
    itemTail: input.items[100],
    length: input.text.length,
  }),
  spec: ["evidence.runtime.stable-key-min-distinct"],
  want: (input) => ({
    itemTail: input.items[100],
    length: input.text.length,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "serializes new enterBoundary behind in-flight resolving close and shares single open across concurrent callers",
  run: async () => {
    const events: string[] = [];
    let nextId = 0;
    let releaseClose1: (() => void) | undefined;
    const target = mintRuntimeBoundary({
      close: async (world) => {
        events.push(`close:start:${world.id}`);
        if (world.id === 1) {
          await new Promise<void>((resolve) => {
            releaseClose1 = resolve;
          });
        }
        events.push(`close:end:${world.id}`);
      },
      kind: "serialize-resolve",
      open: async () => {
        nextId += 1;
        events.push(`open:${nextId}`);
        return { id: nextId };
      },
    });
    const ctrl = getController(target, "serialize-resolve");
    const lease1 = enterBoundary(ctrl);
    await lease1.ready;
    const leaving1 = leaveBoundary(ctrl, lease1);
    await Promise.resolve();
    const lease2a = enterBoundary(ctrl);
    const lease2b = enterBoundary(ctrl);
    await Promise.resolve();
    await Promise.resolve();
    const eventsWhileClosing = [...events];
    releaseClose1?.();
    await leaving1;
    const [w2a, w2b] = await Promise.all([lease2a.ready, lease2b.ready]);
    await leaveBoundary(ctrl, lease2a);
    await leaveBoundary(ctrl, lease2b);
    return {
      eventsWhileClosing,
      finalEvents: events,
      hasClosingAfter: ctrl.closing !== undefined,
      openCalls: nextId,
      sameInstance: w2a === w2b,
      secondId: w2a.id,
    };
  },
  spec: ["evidence.runtime.serialize-close"],
  want: () => ({
    eventsWhileClosing: ["open:1", "close:start:1"],
    finalEvents: [
      "open:1",
      "close:start:1",
      "close:end:1",
      "open:2",
      "close:start:2",
      "close:end:2",
    ],
    hasClosingAfter: false,
    openCalls: 2,
    sameInstance: true,
    secondId: 2,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "recovers cleanly after rejecting and synchronously throwing close while propagating close errors to leaveBoundary",
  run: async () => {
    const events: string[] = [];
    let nextId = 0;
    let rejectClose1: ((err: Error) => void) | undefined;
    const target = mintRuntimeBoundary({
      close: (world) => {
        events.push(`close:${world.id}`);
        if (world.id === 1) {
          return new Promise<void>((_resolve, reject) => {
            rejectClose1 = reject;
          });
        }
        if (world.id === 2) {
          throw new Error("sync-close-boom");
        }
        return undefined;
      },
      kind: "serialize-reject",
      open: async () => {
        nextId += 1;
        events.push(`open:${nextId}`);
        return { id: nextId };
      },
    });
    const ctrl = getController(target, "serialize-reject");
    const lease1 = enterBoundary(ctrl);
    await lease1.ready;
    const leaving1 = leaveBoundary(ctrl, lease1).then(
      () => "ok",
      (err: unknown) => (err instanceof Error ? err.message : String(err))
    );
    await Promise.resolve();
    const lease2 = enterBoundary(ctrl);
    await Promise.resolve();
    const openedBeforeReject = nextId;
    rejectClose1?.(new Error("async-close-boom"));
    const leave1Outcome = await leaving1;
    const w2 = await lease2.ready;

    const leaving2 = leaveBoundary(ctrl, lease2).then(
      () => "ok",
      (err: unknown) => (err instanceof Error ? err.message : String(err))
    );
    const lease3 = enterBoundary(ctrl);
    const leave2Outcome = await leaving2;
    const w3 = await lease3.ready;
    await leaveBoundary(ctrl, lease3);
    return {
      events,
      hasClosingAfter: ctrl.closing !== undefined,
      leave1Outcome,
      leave2Outcome,
      openedBeforeReject,
      w2Id: w2.id,
      w3Id: w3.id,
    };
  },
  spec: ["evidence.runtime.serialize-close-reject"],
  want: () => ({
    events: ["open:1", "close:1", "open:2", "close:2", "open:3", "close:3"],
    hasClosingAfter: false,
    leave1Outcome: "async-close-boom",
    leave2Outcome: "sync-close-boom",
    openedBeforeReject: 1,
    w2Id: 2,
    w3Id: 3,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "propagates async and sync close errors when leaving an opening boundary and resets closing state",
  run: async () => {
    const events: string[] = [];
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      let nextId = 0;
      let resolveOpen1: ((world: { readonly id: number }) => void) | undefined;
      let resolveOpen2: ((world: { readonly id: number }) => void) | undefined;
      let rejectClose1: ((err: Error) => void) | undefined;
      let markClose1Started: (() => void) | undefined;
      const close1Started = new Promise<void>((resolve) => {
        markClose1Started = resolve;
      });
      let markOpen1Started: (() => void) | undefined;
      const open1Started = new Promise<void>((resolve) => {
        markOpen1Started = resolve;
      });
      let markOpen2Started: (() => void) | undefined;
      const open2Started = new Promise<void>((resolve) => {
        markOpen2Started = resolve;
      });

      const target = mintRuntimeBoundary({
        close: (world: { readonly id: number }) => {
          events.push(`close:${world.id}`);
          if (world.id === 1) {
            markClose1Started?.();
            return new Promise<void>((_resolve, reject) => {
              rejectClose1 = reject;
            });
          }
          if (world.id === 2) {
            throw new Error("opening-sync-close-boom");
          }
          return undefined;
        },
        kind: "opening-close-reject",
        open: () => {
          nextId += 1;
          const id = nextId;
          events.push(`open:${id}`);
          if (id === 1) {
            markOpen1Started?.();
            return new Promise<{ readonly id: number }>((resolve) => {
              resolveOpen1 = resolve;
            });
          }
          if (id === 2) {
            markOpen2Started?.();
            return new Promise<{ readonly id: number }>((resolve) => {
              resolveOpen2 = resolve;
            });
          }
          return Promise.resolve({ id });
        },
      });

      const ctrl = getController(target, "opening-close-reject");
      const lease1 = enterBoundary(ctrl);
      await open1Started;
      const lease1StateAtLeave = lease1.span.state;
      const leaving1 = leaveBoundary(ctrl, lease1).then(
        () => "ok",
        (err: unknown) => (err instanceof Error ? err.message : String(err))
      );

      resolveOpen1?.({ id: 1 });
      await close1Started;

      const lease2 = enterBoundary(ctrl);
      await Promise.resolve();
      const openedBeforeReject = nextId;
      rejectClose1?.(new Error("opening-async-close-boom"));
      const leave1Outcome = await leaving1;
      const closingAfterLeave1 = ctrl.closing !== undefined;
      const barriersAfterLeave1 = ctrl.closingBarriers.size;

      await open2Started;
      const lease2StateAtLeave = lease2.span.state;
      const leaving2 = leaveBoundary(ctrl, lease2).then(
        () => "ok",
        (err: unknown) => (err instanceof Error ? err.message : String(err))
      );
      resolveOpen2?.({ id: 2 });
      const leave2Outcome = await leaving2;
      const closingAfterLeave2 = ctrl.closing !== undefined;
      const barriersAfterLeave2 = ctrl.closingBarriers.size;

      const lease3 = enterBoundary(ctrl);
      const w3 = await lease3.ready;
      await leaveBoundary(ctrl, lease3);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });

      return {
        barriersAfterLeave1,
        barriersAfterLeave2,
        closingAfterLeave1,
        closingAfterLeave2,
        events,
        finalBarriers: ctrl.closingBarriers.size,
        hasClosingAfter: ctrl.closing !== undefined,
        leave1Outcome,
        leave2Outcome,
        lease1StateAtLeave,
        lease2StateAtLeave,
        openedBeforeReject,
        unhandledCount: unhandled.length,
        w3Id: w3.id,
      };
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  },
  spec: ["evidence.runtime.opening-close-reject"],
  want: () => ({
    barriersAfterLeave1: 0,
    barriersAfterLeave2: 0,
    closingAfterLeave1: false,
    closingAfterLeave2: false,
    events: ["open:1", "close:1", "open:2", "close:2", "open:3", "close:3"],
    finalBarriers: 0,
    hasClosingAfter: false,
    leave1Outcome: "opening-async-close-boom",
    leave2Outcome: "opening-sync-close-boom",
    lease1StateAtLeave: "opening",
    lease2StateAtLeave: "opening",
    openedBeforeReject: 1,
    unhandledCount: 0,
    w3Id: 3,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "abandons a queued span without invoking open or close when left synchronously before open starts",
  run: async () => {
    const events: string[] = [];
    let nextId = 0;
    const target = mintRuntimeBoundary({
      close: (world: { readonly id: number }) => {
        events.push(`close:${world.id}`);
      },
      kind: "pre-open-abandon",
      open: (signal) => {
        nextId += 1;
        const id = nextId;
        events.push(`open:${id}:${signal.aborted ? "aborted" : "active"}`);
        return Promise.resolve({ id });
      },
    });

    const ctrl = getController(target, "pre-open-abandon");
    const lease1 = enterBoundary(ctrl);
    const lease1StateAtLeave = lease1.span.state;
    await leaveBoundary(ctrl, lease1);
    const lease1Abandoned = lease1.span.abandoned;
    await lease1.ready;
    await Promise.resolve();
    const openCountAfterAbandon = nextId;

    const lease2 = enterBoundary(ctrl);
    const w2 = await lease2.ready;
    await leaveBoundary(ctrl, lease2);

    return {
      events,
      finalBarriers: ctrl.closingBarriers.size,
      hasClosingAfter: ctrl.closing !== undefined,
      lease1Abandoned,
      lease1StateAtLeave,
      openCountAfterAbandon,
      w2Id: w2.id,
    };
  },
  spec: ["evidence.runtime.pre-open-abandon"],
  want: () => ({
    events: ["open:1:active", "close:1"],
    finalBarriers: 0,
    hasClosingAfter: false,
    lease1Abandoned: true,
    lease1StateAtLeave: "queued",
    openCountAfterAbandon: 0,
    w2Id: 1,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "skips abandoned span 2 and opens span 3 directly after span 1 closes", 
  run: async () => {
    const events: string[] = [];
    let nextId = 0;
    const closeResolvers = new Map<number, () => void>();
    const closeStartedResolvers = new Map<number, () => void>();
    const closeStarted = new Map<number, Promise<void>>([
      [1, new Promise<void>((resolve) => { closeStartedResolvers.set(1, resolve); })],
      [2, new Promise<void>((resolve) => { closeStartedResolvers.set(2, resolve); })],
    ]);
    const target = mintRuntimeBoundary({
      close: async (world) => {
        events.push(`close:start:${world.id}`);
        if (world.id <= 2) {
          const done = new Promise<void>((resolve) => {
            closeResolvers.set(world.id, resolve);
          });
          closeStartedResolvers.get(world.id)?.();
          await done;
        }
        events.push(`close:end:${world.id}`);
      },
      kind: "serialize-chained",
      open: async () => {
        nextId += 1;
        events.push(`open:${nextId}`);
        return { id: nextId };
      },
    });
    const ctrl = getController(target, "serialize-chained");
    const lease1 = enterBoundary(ctrl);
    await lease1.ready;
    const leaving1 = leaveBoundary(ctrl, lease1);
    await closeStarted.get(1);
    const lease2 = enterBoundary(ctrl);
    const leaving2 = leaveBoundary(ctrl, lease2);
    const lease3 = enterBoundary(ctrl);
    closeResolvers.get(1)?.();
    await leaving1;
    await leaving2;
    const w3 = await lease3.ready;
    const eventsBeforeClose2 = [...events];
    const leaving3 = leaveBoundary(ctrl, lease3);
    await closeStarted.get(2);
    closeResolvers.get(2)?.();
    await leaving3;
    return {
      eventsBeforeClose2,
      finalEvents: events,
      hasClosingAfter: ctrl.closing !== undefined,
      w3Id: w3.id,
    };
  },
  spec: ["evidence.runtime.serialize-close-chained"],
  want: () => ({
    eventsBeforeClose2: [
      "open:1",
      "close:start:1",
      "close:end:1",
      "open:2",
    ],
    finalEvents: [
      "open:1",
      "close:start:1",
      "close:end:1",
      "open:2",
      "close:start:2",
      "close:end:2",
    ],
    hasClosingAfter: false,
    w3Id: 2,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "prevents EADDRINUSE conflicts on an exclusive resource across back-to-back spans",
  run: async () => {
    let heldBy: number | undefined;
    let nextId = 0;
    const target = mintRuntimeBoundary({
      close: async (world) => {
        await new Promise((resolve) => setTimeout(resolve, 15));
        if (heldBy === world.id) heldBy = undefined;
      },
      kind: "exclusive-port",
      open: async () => {
        nextId += 1;
        if (heldBy !== undefined) {
          throw new Error(`EADDRINUSE: port still held by span ${heldBy}`);
        }
        heldBy = nextId;
        return { id: nextId };
      },
    });
    const ctrl = getController(target, "exclusive-port");
    const lease1 = enterBoundary(ctrl);
    const w1 = await lease1.ready;
    const leaving1 = leaveBoundary(ctrl, lease1);
    const lease2 = enterBoundary(ctrl);
    const w2 = await lease2.ready;
    await leaving1;
    await leaveBoundary(ctrl, lease2);
    return {
      heldAfter: heldBy !== undefined,
      w1Id: w1.id,
      w2Id: w2.id,
    };
  },
  spec: ["evidence.runtime.exclusive-resource"],
  want: () => ({
    heldAfter: false,
    w1Id: 1,
    w2Id: 2,
  }),
});

{
  let inUse = false;
  let overlapDetected = false;
  let openCount = 0;
  let closeCount = 0;
  const sharedConcurrentBoundary = mintRuntimeBoundary({
    close: async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
      inUse = false;
      closeCount += 1;
    },
    kind: "concurrent-exclusive",
    open: async () => {
      if (inUse) {
        overlapDetected = true;
        throw new Error("EADDRINUSE: concurrent boundary open overlapped in-flight close");
      }
      inUse = true;
      openCount += 1;
      return { id: openCount };
    },
  });

  describe.concurrent("concurrent suites sharing a RuntimeBoundary", () => {
    describe("concurrent span 1", () => {
      scenario({
        boundary: sharedConcurrentBoundary,
        name: "runs span 1 without overlapping teardown",
        run: async (world) => ({
          id: world.id,
          inUse,
          overlapDetected,
        }),
        spec: ["evidence.runtime.concurrent-boundary"],
        want: () => ({
          id: 1,
          inUse: true,
          overlapDetected: false,
        }),
      });
    });

    describe("concurrent span 2", () => {
      beforeAll(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      scenario({
        boundary: sharedConcurrentBoundary,
        name: "waits for span 1 teardown before opening span 2",
        run: async (world) => ({
          closeCount,
          id: world.id,
          inUse,
          overlapDetected,
        }),
        spec: ["evidence.runtime.concurrent-boundary"],
        want: () => ({
          closeCount: 1,
          id: 2,
          inUse: true,
          overlapDetected: false,
        }),
      });
    });
  });
}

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
    "record", "array", "map-key", "map-value", "set-value", "cycle",
    "foreign-map-key", "foreign-map-value", "foreign-set-value", "callable", "callable-data",
  ] as const,
  name: "rejects nested thenables in concrete evidence across native containers and realms",
  run: (kind) => {
    const pending = new Promise<number>(() => {});
    const callable = () => 1;
    const thenable = Object.assign(() => 1, { then() {} });
    const pendingCallable = Object.assign(function () { return 1; }, { observation: { nested: pending } });
    const concreteCallable = Object.assign(function () { return 1; }, { observation: { nested: 7 } });
    const ctx = vm.createContext({});
    const observation = (invalid: boolean): unknown => {
      const value = invalid ? pending : 1;
      switch (kind) {
        case "record": return { value };
        case "array": return [value];
        case "map-key": return new Map([[value, "entry"]]);
        case "map-value": return new Map([["entry", value]]);
        case "set-value": return new Set([value]);
        case "cycle": {
          const cycle: { value: unknown; self?: unknown } = { value };
          cycle.self = cycle;
          return cycle;
        }
        case "foreign-map-key":
        case "foreign-map-value":
        case "foreign-set-value": {
          ctx.value = value;
          const expression = kind === "foreign-map-key"
            ? 'new Map([[value, "entry"]])'
            : kind === "foreign-map-value"
              ? 'new Map([["entry", value]])'
              : "new Set([value])";
          return vm.runInContext(expression, ctx);
        }
        case "callable": return invalid ? thenable : callable;
        case "callable-data": return invalid ? pendingCallable : concreteCallable;
      }
    };
    const bad = () => ({ value: observation(true) });
    const good = () => ({ value: observation(false) });
    return {
      concreteError: captureMessage(() => assertEvidenceEqual(good(), good())),
      runError: captureMessage(() => assertEvidenceEqual(bad(), bad())),
      wantError: captureMessage(() => assertEvidenceEqual(good(), bad())),
    };
  },
  spec: ["evidence.runtime.sync-only"],
  want: () => ({
    concreteError: "",
    runError: "run() must be synchronous",
    wantError: "want() must be synchronous",
  }),
});

property({
  cases: ["run", "want"] as const,
  name: "inspects the root then method once when validating concrete nested evidence",
  run: (phase) => {
    let reads = 0;
    const evidence = {
      value: 1,
      get then() {
        reads += 1;
        return undefined;
      },
    };
    return { message: captureMessage(() => assertValidEvidence(evidence, phase)), reads };
  },
  spec: ["evidence.runtime.sync-only"],
  want: () => ({ message: "", reads: 1 }),
});

property({
  cases: [
    { actual: { value: 1 }, expectWantSyncError: true, label: "valid-actual" },
    { actual: undefined, expectWantSyncError: false, label: "missing-actual" },
  ] as const,
  name: "rejects one-shot throwingThenable in paired assertEvidenceEqual without re-reading then",
  run: (entry) => {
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
    let caught: unknown;
    try {
      assertEvidenceEqual(entry.actual, throwingThenable);
    } catch (err) {
      caught = err;
    }
    return {
      isTypeError: caught instanceof TypeError,
      message: caught instanceof Error ? caught.message : "",
      thenAccess,
    };
  },
  spec: ["evidence.runtime.sync-only"],
  want: (entry) => ({
    isTypeError: entry.expectWantSyncError,
    message: entry.expectWantSyncError
      ? "want() must be synchronous"
      : "run did not return evidence. Return a concrete value on every path; on early failure, return the failure object itself.",
    thenAccess: 1,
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
    {
      countKey: "throwingThenablePropertyWantCalls",
      expectedError: "TypeError: want() must be synchronous",
      testName: "throwingThenable want inside property throws TypeError without shrinking",
    },
    {
      countKey: "throwingThenableScenarioWantCalls",
      expectedError: "TypeError: want() must be synchronous",
      testName: "throwingThenable want inside scenario throws TypeError without shrinking",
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
    const shrunkMatch = /Shrunk (\d+) time\(s\)/.exec(output);
    const shrinkCount = shrunkMatch?.[1] ? Number(shrunkMatch[1]) : 0;
    const isShrunkToMinimal = (text: string): boolean => {
      const m = /Shrunk (\d+) time\(s\)/.exec(text);
      const count = m?.[1] ? Number(m[1]) : 0;
      return (
        text.includes("Property failed after") &&
        text.includes("Counterexample: [11]") &&
        count > 0
      );
    };
    const noShrinkControl = [
      "Property failed after 2 tests",
      '{ seed: 42, path: "1", endOnFailure: true }',
      "Counterexample: [99]",
      "Shrunk 0 time(s)",
    ].join("\n");
    return {
      exitZero: res.status === 0,
      hasCounterexample11: output.includes("Counterexample: [11]"),
      hasPropertyFailed: output.includes("Property failed after"),
      hasUserError: output.includes(entry.expectedError),
      noShrinkControlRejected: !isShrunkToMinimal(noShrinkControl),
      ranMultipleTimes: (counts[entry.countKey] ?? 0) > 1,
      shrunkAtLeastOnce: shrinkCount > 0,
    };
  },
  spec: ["evidence.runtime.user-type-error-shrink"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    hasCounterexample11: true,
    hasPropertyFailed: true,
    hasUserError: true,
    noShrinkControlRejected: true,
    ranMultipleTimes: true,
    shrunkAtLeastOnce: true,
  }),
});

property({
  cases: ["empty-scenario-1", "empty-scenario-2"],
  name: "rejects empty scenario() cases synchronously before opening boundary",
  run: (name) => {
    let openCalls = 0;
    const unusedBoundary = mintRuntimeBoundary({
      kind: "unused",
      open: () => {
        openCalls += 1;
        return { ok: true };
      },
    });
    let errorName = "";
    let errorMessage = "";
    try {
      scenario({
        boundary: unusedBoundary,
        cases: [] as unknown as readonly [number],
        name,
        run: (_world, n) => ({ n }),
        spec: ["evidence.runtime.empty-scenario-cases"],
        want: (n) => ({ n }),
      });
    } catch (err) {
      errorName = err instanceof Error ? err.name : "";
      errorMessage = err instanceof Error ? err.message : String(err);
    }
    return {
      errorMessage,
      errorName,
      openCalls,
    };
  },
  spec: ["evidence.runtime.empty-scenario-cases"],
  want: () => ({
    errorMessage: "scenario() cases requires at least 1 item",
    errorName: "RangeError",
    openCalls: 0,
  }),
});

property({
  cases: ["empty-walk-1", "empty-walk-2"],
  name: "rejects empty walk() cases synchronously before loading Playwright",
  run: (name) => {
    let errorName = "";
    let errorMessage = "";
    try {
      walk({
        cases: [] as unknown as readonly [number],
        name,
        run: (_ctx, n) => ({ n }),
        spec: ["evidence.runtime.empty-walk-cases"],
        want: (n) => ({ n }),
      });
    } catch (err) {
      errorName = err instanceof Error ? err.name : "";
      errorMessage = err instanceof Error ? err.message : String(err);
    }
    return {
      errorMessage,
      errorName,
    };
  },
  spec: ["evidence.runtime.empty-walk-cases"],
  want: () => ({
    errorMessage: "walk() cases requires at least 1 item",
    errorName: "RangeError",
  }),
});

property({
  cases: [
    "failing arb.pre property shrinks counterexample",
    "failing arb.pre scenario shrinks counterexample",
  ],
  name: "shrinks failing property and scenario counterexamples when arb.pre rejects inputs",
  run: (testName) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "test/fixtures/negative/precondition-runtime.spec.ts",
        "-t",
        testName,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = stripVTControlCharacters(`${res.stdout ?? ""}${res.stderr ?? ""}`);
    return {
      exitZero: res.status === 0,
      hasCounterexample40: output.includes("Counterexample: [40]"),
      hasInput40: output.includes("Input: 40"),
      hasMinDistinctError: output.includes("distinct arb inputs (minimum 20)"),
      hasShrunk: output.includes("Shrunk") && output.includes("Property failed after"),
    };
  },
  spec: ["evidence.runtime.pre-shrink"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    hasCounterexample40: true,
    hasInput40: true,
    hasMinDistinctError: false,
    hasShrunk: true,
  }),
});

property({
  cases: [
    "narrow arb.pre property fails minDistinct",
    "narrow arb.pre scenario fails minDistinct",
  ],
  name: "still enforces minDistinct RangeError when arb.pre leaves fewer than 20 distinct inputs",
  run: (testName) => {
    const root = path.resolve(import.meta.dirname, "..");
    const vitestBin = path.join(root, "node_modules/.bin/vitest");
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
        "test/fixtures/negative/precondition-runtime.spec.ts",
        "-t",
        testName,
      ],
      { cwd: root, encoding: "utf8" }
    );
    const output = stripVTControlCharacters(`${res.stdout ?? ""}${res.stderr ?? ""}`);
    return {
      exitZero: res.status === 0,
      hasMinDistinctError: /observed only [0-5] distinct arb inputs \(minimum 20\)/.test(output),
      hasRangeError: output.includes("RangeError"),
    };
  },
  spec: ["evidence.runtime.pre-min-distinct"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    hasMinDistinctError: true,
    hasRangeError: true,
  }),
});

property({
  cases: [1, 2],
  name: "rejects sparse hole-only arrays in run and want evidence while accepting arrays with observed elements",
  run: (n) => {
    const capture = (fn: () => void): string => {
      try {
        fn();
        return "ok";
      } catch (error) {
        return error instanceof Error ? error.message : String(error);
      }
    };
    const sparseMapped = Array(n).map(() => 1);
    const sparseWithNonIndexProp = Object.assign(Array(n), { foo: "bar" });
    const hugeSparse = new Array(1_000_000_000);
    const partialSparse: unknown[] = [];
    partialSparse[1] = n;

    return {
      acceptsPartialSparse: capture(() => assertEvidenceEqual(partialSparse, partialSparse)),
      acceptsUndefinedEntry: capture(() => assertEvidenceEqual([undefined], [undefined])),
      acceptsZeroEntry: capture(() => assertEvidenceEqual([0], [0])),
      rejectsHugeSparseRun: capture(() => assertValidEvidence(hugeSparse, "run")).includes("run did not return evidence"),
      rejectsNonIndexPropSparseRun: capture(() => assertValidEvidence(sparseWithNonIndexProp, "run")).includes(
        "run did not return evidence"
      ),
      rejectsSparseEqualPair: capture(() => assertEvidenceEqual(sparseMapped, Array(n).map(() => 2))).includes(
        "run did not return evidence"
      ),
      rejectsSparseWant: capture(() => assertEvidenceEqual([1], sparseMapped)).includes("want did not return evidence"),
    };
  },
  spec: ["evidence.runtime.sparse-array-guard"],
  want: () => ({
    acceptsPartialSparse: "ok",
    acceptsUndefinedEntry: "ok",
    acceptsZeroEntry: "ok",
    rejectsHugeSparseRun: true,
    rejectsNonIndexPropSparseRun: true,
    rejectsSparseEqualPair: true,
    rejectsSparseWant: true,
  }),
});

property({
  cases: ["both-1", "both-2"],
  name: "rejects JS callers passing both arb and cases or seed without arb synchronously before opening boundary",
  run: (suffix) => {
    let openCalls = 0;
    const boundary = mintRuntimeBoundary({
      kind: `exclusivity-${suffix}`,
      open: () => {
        openCalls += 1;
        return { ready: true };
      },
    });
    const capture = (fn: () => void): string => {
      try {
        fn();
        return "ok";
      } catch (error) {
        return error instanceof TypeError ? error.message : `other:${String(error)}`;
      }
    };
    const prop = property as unknown as (opts: Record<string, unknown>) => void;
    const scen = scenario as unknown as (opts: Record<string, unknown>) => void;

    return {
      openCalls,
      propBoth: capture(() =>
        prop({
          arb: arb.integer(),
          cases: [1, 2],
          name: `prop-both-${suffix}`,
          run: (x: number) => ({ x }),
          spec: [`exclusivity.prop.both.${suffix}`],
          want: (x: number) => ({ x }),
        })
      ),
      propCasesWithSeed: capture(() =>
        prop({
          cases: [1, 2],
          name: `prop-seed-${suffix}`,
          run: (x: number) => ({ x }),
          seed: 42,
          spec: [`exclusivity.prop.seed.${suffix}`],
          want: (x: number) => ({ x }),
        })
      ),
      scenBoth: capture(() =>
        scen({
          arb: arb.integer(),
          boundary,
          cases: [1, 2],
          name: `scen-both-${suffix}`,
          run: async (_w: unknown, x: number) => ({ x }),
          spec: [`exclusivity.scen.both.${suffix}`],
          want: (x: number) => ({ x }),
        })
      ),
      scenCasesWithSeed: capture(() =>
        scen({
          boundary,
          cases: [1, 2],
          name: `scen-cases-seed-${suffix}`,
          run: async (_w: unknown, x: number) => ({ x }),
          seed: 42,
          spec: [`exclusivity.scen.cases.seed.${suffix}`],
          want: (x: number) => ({ x }),
        })
      ),
      scenSingleWithSeed: capture(() =>
        scen({
          boundary,
          name: `scen-single-seed-${suffix}`,
          run: async () => ({ ok: 1 }),
          seed: 42,
          spec: [`exclusivity.scen.single.seed.${suffix}`],
          want: () => ({ ok: 1 }),
        })
      ),
    };
  },
  spec: ["evidence.runtime.arb-cases-exclusivity"],
  want: () => ({
    openCalls: 0,
    propBoth: "property() cannot specify both arb and cases",
    propCasesWithSeed: "property() seed requires arb",
    scenBoth: "scenario() cannot specify both arb and cases",
    scenCasesWithSeed: "scenario() seed requires arb",
    scenSingleWithSeed: "scenario() seed requires arb",
  }),
});

const explicitPromiseRuntimeBoundary = mintRuntimeBoundary<"explicit-promise-rt", Promise<{ readonly id: number }>>({
  close: async (world) => {
    if (typeof (world as unknown as { then?: unknown }).then === "function") {
      throw new Error("close received unresolved Promise");
    }
  },
  kind: "explicit-promise-rt",
  open: () => Promise.resolve({ id: 7 }),
});

scenario({
  boundary: explicitPromiseRuntimeBoundary,
  name: "delivers awaited world to run and close when explicit Promise world type is passed to mintRuntimeBoundary",
  run: async (world) => ({
    hasThen: typeof (world as unknown as { then?: unknown }).then === "function",
    id: world.id,
  }),
  spec: ["evidence.runtime.explicit-promise-world"],
  want: () => ({
    hasThen: false,
    id: 7,
  }),
});

const wrapResolvedBoundary = <K extends string, W>(
  kind: K & ValidSpec<K>,
  open: () => W,
  close: (world: Awaited<W>) => void
): RuntimeBoundary<K, Awaited<W>> => mintRuntimeBoundary<K, W>({ kind, open, close });

const genericAsyncBoundary = wrapResolvedBoundary(
  "generic-async-world",
  () => Promise.resolve({ id: 11 }),
  (world) => {
    if (world.id !== 11) throw new Error("close did not receive the resolved generic world");
  }
);

scenario({
  boundary: genericAsyncBoundary,
  name: "generic boundary adapter receives only its resolved async world in run and close",
  run: (world) => ({ id: world.id }),
  spec: ["evidence.runtime.generic-resolved-world"],
  want: () => ({ id: 11 }),
});

const mutableBoundaryOptions = {
  kind: "captured-open",
  open: () => ({ id: 1 }),
};
const capturedOpenBoundary = mintRuntimeBoundary(mutableBoundaryOptions);
mutableBoundaryOptions.open = () => ({ id: 2 });
scenario({
  boundary: capturedOpenBoundary,
  name: "minted boundary retains its captured open operation",
  run: (world) => ({ id: world.id }),
  spec: ["evidence.runtime.captured-open"],
  want: () => ({ id: 1 }),
});
property({
  cases: [1, 2],
  name: "reports symbol and array presence differences in mismatch diagnostics",
  run: (n) => {
    const tag = Symbol("tag");
    const symMsg = captureMessage(() => assertEvidenceEqual({ id: n, [tag]: "wrong" }, { id: n + 1, [tag]: "right" }));
    const sparseMsg = captureMessage(() => assertEvidenceEqual([, undefined], [undefined, undefined]));
    const extraMsg = captureMessage(() => assertEvidenceEqual([1, 2], [1]));
    return {
      hasSymbolDiff: symMsg.includes(`[${String(tag)}]`),
      hasIdDiff: symMsg.includes(`  .id: expected ${n + 1}, received ${n}`),
      hasSparseDiff: sparseMsg.includes("  $[0]: missing"),
      hasExtraDiff: extraMsg.includes("  $[1]: extra"),
      equalControl: captureMessage(() => assertEvidenceEqual([1, undefined], [1, undefined])) === "",
    };
  },
  spec: ["evidence.runtime.diff-symbol-array"],
  want: () => ({ hasSymbolDiff: true, hasIdDiff: true, hasSparseDiff: true, hasExtraDiff: true, equalControl: true }),
});

property({
  cases: [1, 2],
  name: "distinguishes custom-inspect values by semantic value",
  run: () => {
    class Quantity {
      readonly n: number;
      constructor(n: number) { this.n = n; }
      [Symbol.for("nodejs.util.inspect.custom")]() { return "Quantity"; }
    }
    return { distinct: new Set([stableKey(new Quantity(1)), stableKey(new Quantity(2))]).size, duplicate: new Set([stableKey(new Quantity(1)), stableKey(new Quantity(1))]).size };
  },
  spec: ["evidence.runtime.stable-key-custom-inspect"],
  want: () => ({ distinct: 2, duplicate: 1 }),
});

property({
  cases: [1, 2],
  name: "rejects opaque private-only evidence",
  run: (n) => {
    class Hidden {
      #value: number;
      constructor(v: number) { this.#value = v; }
      read() { return this.#value; }
    }
    const hiddenKey = Symbol("opaque");
    const nestedArray = (v: number) => Object.assign(new Map([["x", n]]), {
      metadata: Object.defineProperty([0], hiddenKey, { value: new Hidden(v), enumerable: false }),
    });
    return {
      top: captureMessage(() => assertEvidenceEqual(new Hidden(n), new Hidden(n))) !== "",
      nested: captureMessage(() => assertEvidenceEqual({ h: new Hidden(n) }, { h: new Hidden(n) })) !== "",
      mapField: captureMessage(() => assertEvidenceEqual(
        Object.assign(new Map([["x", n]]), { metadata: new Hidden(n + 1) }),
        Object.assign(new Map([["x", n]]), { metadata: new Hidden(n) })
      )).includes("did not return evidence"),
      setField: captureMessage(() => assertEvidenceEqual(
        Object.assign(new Set([n]), { metadata: new Hidden(n + 1) }),
        Object.assign(new Set([n]), { metadata: new Hidden(n) })
      )).includes("did not return evidence"),
      nestedArrayField: captureMessage(() => assertEvidenceEqual(nestedArray(n + 1), nestedArray(n))).includes("did not return evidence"),
      mapEntry: captureMessage(() => assertEvidenceEqual(new Map([["h", new Hidden(n)]]), new Map([["h", new Hidden(n)]]))).includes("did not return evidence"),
      setItem: captureMessage(() => assertEvidenceEqual(new Set([new Hidden(n)]), new Set([new Hidden(n)]))).includes("did not return evidence"),
      publicControl: captureMessage(() => assertEvidenceEqual({ v: n }, { v: n })) === "",
      collectionControl: captureMessage(() => assertEvidenceEqual(
        Object.assign(new Map([["x", n]]), { metadata: { v: n } }),
        Object.assign(new Map([["x", n]]), { metadata: { v: n } })
      )) === "",
    };
  },
  spec: ["evidence.runtime.opaque-private"],
  want: () => ({ top: true, nested: true, mapField: true, setField: true, nestedArrayField: true, mapEntry: true, setItem: true, publicControl: true, collectionControl: true }),
});

property({
  cases: [1, 2],
  name: "preserves URL and owned URLSearchParams link in clones",
  run: () => {
    const urlA = new URL("https://example.test/?q=old");
    const forward = deepClone({ url: urlA, params: urlA.searchParams });
    const urlB = new URL("https://example.test/?q=old");
    const reverse = deepClone({ params: urlB.searchParams, url: urlB });
    forward.params.set("q", "new");
    return {
      forwardLinked: forward.params === forward.url.searchParams,
      reverseLinked: reverse.params === reverse.url.searchParams,
      originalUntouched: urlA.searchParams.get("q") === "old",
      standalone: deepClone(new URLSearchParams("q=old")).get("q") === "old",
    };
  },
  spec: ["evidence.runtime.url-params-link"],
  want: () => ({ forwardLinked: true, reverseLinked: true, originalUntouched: true, standalone: true }),
});

const linkedCollectionOwner = (kind: "map" | "set", paramsFirst: boolean) => {
  const url = new URL("https://example.test/?q=old");
  const container = Object.assign(
    kind === "map" ? new Map([["x", 3]]) : new Set([3]),
    { url }
  );
  return paramsFirst
    ? { kind, paramsFirst, params: url.searchParams, container }
    : { kind, paramsFirst, container, params: url.searchParams };
};

property({
  cases: [
    linkedCollectionOwner("map", true),
    linkedCollectionOwner("map", false),
    linkedCollectionOwner("set", true),
    linkedCollectionOwner("set", false),
  ],
  name: "preserves linked URL owners in added Map and Set fields regardless of discovery order",
  run: (input) => {
    input.params.set("q", "new");
    return {
      same: input.params === input.container.url.searchParams,
      query: input.container.url.searchParams.get("q"),
    };
  },
  spec: ["evidence.runtime.url-params-link"],
  want: () => ({ same: true, query: "new" }),
});

property({
  cases: [true, false],
  name: "preserves linked URL owners on intrinsic typed-view backing buffers in both discovery orders",
  run: (paramsFirst) => {
    const observations = [];
    for (const shared of [false, true]) {
      for (const dataView of [false, true]) {
        for (const shadow of [false, true]) {
          const url = new URL("https://example.test/?q=old");
          const backing = Object.assign(shared ? new SharedArrayBuffer(4) : new ArrayBuffer(4), { url });
          const view = dataView ? new DataView(backing) : new Uint8Array(backing);
          if (shadow) Object.defineProperty(view, "buffer", {
            configurable: true,
            value: Object.assign(new ArrayBuffer(1), { marker: "shadow" }),
          });
          const cloned = deepClone(paramsFirst
            ? { params: url.searchParams, view }
            : { view, params: url.searchParams });
          const proto = dataView ? DataView.prototype : Object.getPrototypeOf(Uint8Array.prototype) as object;
          const nativeBacking = Object.getOwnPropertyDescriptor(proto, "buffer")!.get!.call(cloned.view) as ArrayBufferLike & { url: URL };
          cloned.params.set("q", "new");
          observations.push({
            linked: cloned.params === nativeBacking.url.searchParams,
            changed: nativeBacking.url.searchParams.get("q"),
            original: url.searchParams.get("q"),
            backingDistinct: nativeBacking !== backing,
            publicBufferCorrect: shadow
              ? (cloned.view.buffer as ArrayBuffer & { marker?: string }).marker === "shadow" && cloned.view.buffer !== view.buffer
              : cloned.view.buffer === nativeBacking,
          });
        }
      }
    }
    return { observations };
  },
  spec: ["evidence.runtime.url-params-link"],
  want: () => ({
    observations: Array.from({ length: 8 }, () => ({
      linked: true,
      changed: "new",
      original: "old",
      backingDistinct: true,
      publicBufferCorrect: true,
    })),
  }),
});

property({
  cases: [1, 2],
  name: "evaluates want before run so shared mutation cannot change expected",
  run: (n) => {
    let seen = 0;
    const prepared = prepareCase(n, () => ({ n: seen }), "cases");
    seen = n + 99;
    return { passesWithPreRunExpected: captureMessage(() => prepared.check({ n: 0 })) === "" };
  },
  spec: ["evidence.runtime.want-before-run"],
  want: () => ({ passesWithPreRunExpected: true }),
});

property({
  cases: [1, 2],
  name: "rejects duplicate-only finite cases",
  run: () => {
    class Hidden {
      #secret: number;
      constructor(secret: number) { this.#secret = secret; }
      readSecret(): number { return this.#secret; }
    }
    const taggedMap = (tag: number) =>
      Object.defineProperty(new Map([["x", 3]]), "tag", { value: tag, enumerable: false });
    const taggedEntryMap = (tag: number) =>
      new Map([["x", Object.defineProperty({ n: 3 }, "tag", { value: tag, enumerable: false })]]);
    const sharedDate = new Date(0);
    const sharedHidden = new Hidden(1);
    const cyclicA = (): { self?: unknown } => { const obj: { self?: unknown } = {}; obj.self = obj; return obj; };
    const sameRefAliased = () => { const leaf = { v: 1 }; return { left: leaf, right: leaf }; };
    const duplicate = "property() cases requires at least 2 distinct inputs";
    const expectRejected = (cases: readonly [unknown, unknown, ...unknown[]]) =>
      captureMessage(() => property({ cases, name: "dup-check", run: (x) => ({ ok: x === x }), spec: ["evidence.runtime.duplicate-cases"], want: () => ({ ok: true }) })) === duplicate;
    const sharedCyclic = cyclicA();
    const sharedAliased = sameRefAliased();
    const ResizableAB = ArrayBuffer as unknown as new (
      byteLength: number,
      options?: { readonly maxByteLength?: number }
    ) => ArrayBuffer & { resize(n: number): void };
    const GrowableSAB = SharedArrayBuffer as unknown as new (
      byteLength: number,
      options?: { readonly maxByteLength?: number }
    ) => SharedArrayBuffer;
    const shrunkDataView = (byteOffset: number, byteLength?: number): DataView => {
      const ab = new ResizableAB(8, { maxByteLength: 16 });
      const view = byteLength === undefined ? new DataView(ab, byteOffset) : new DataView(ab, byteOffset, byteLength);
      ab.resize(2);
      return view;
    };
    const shrunkUint8 = (byteOffset: number, length?: number): Uint8Array => {
      const ab = new ResizableAB(8, { maxByteLength: 16 });
      const view = length === undefined ? new Uint8Array(ab, byteOffset) : new Uint8Array(ab, byteOffset, length);
      ab.resize(2);
      return view;
    };
    return {
      primitive: expectRejected(["same", "same"]),
      date: expectRejected([new Date(0), new Date(0)]),
      map: expectRejected([new Map([["x", 3]]), new Map([["x", 3]])]),
      set: expectRejected([new Set([3]), new Set([3])]),
      regex: expectRejected([/abc/g, /abc/g]),
      url: expectRejected([new URL("https://example.test/?q=1"), new URL("https://example.test/?q=1")]),
      params: expectRejected([new URLSearchParams("q=1"), new URLSearchParams("q=1")]),
      typedArray: expectRejected([new Uint8Array([1, 2]), new Uint8Array([1, 2])]),
      resizableUint8TrackingDup: expectRejected([
        new Uint8Array(new ResizableAB(4, { maxByteLength: 8 })),
        new Uint8Array(new ResizableAB(4, { maxByteLength: 8 })),
      ]),
      resizableUint8FixedDup: expectRejected([
        new Uint8Array(new ResizableAB(4, { maxByteLength: 8 }), 0, 4),
        new Uint8Array(new ResizableAB(4, { maxByteLength: 8 }), 0, 4),
      ]),
      resizableDataViewTrackingDup: expectRejected([
        new DataView(new ResizableAB(4, { maxByteLength: 8 })),
        new DataView(new ResizableAB(4, { maxByteLength: 8 })),
      ]),
      resizableDataViewFixedDup: expectRejected([
        new DataView(new ResizableAB(4, { maxByteLength: 8 }), 0, 4),
        new DataView(new ResizableAB(4, { maxByteLength: 8 }), 0, 4),
      ]),
      oobDataViewFixedDup: expectRejected([shrunkDataView(4, 3), shrunkDataView(4, 3)]),
      oobDataViewTrackingDup: expectRejected([shrunkDataView(4), shrunkDataView(4)]),
      oobUint8FixedDup: expectRejected([shrunkUint8(4, 3), shrunkUint8(4, 3)]),
      oobUint8TrackingDup: expectRejected([shrunkUint8(4), shrunkUint8(4)]),
      growableUint8TrackingDup: expectRejected([
        new Uint8Array(new GrowableSAB(4, { maxByteLength: 8 })),
        new Uint8Array(new GrowableSAB(4, { maxByteLength: 8 })),
      ]),
      growableUint8FixedDup: expectRejected([
        new Uint8Array(new GrowableSAB(4, { maxByteLength: 8 }), 0, 4),
        new Uint8Array(new GrowableSAB(4, { maxByteLength: 8 }), 0, 4),
      ]),
      ordinaryFixedBufferDup: expectRejected([
        new Uint8Array(new ArrayBuffer(4)),
        new Uint8Array(new ArrayBuffer(4), 0, 4),
      ]),
      sharedDateRef: expectRejected([sharedDate, sharedDate]),
      sharedHiddenRef: expectRejected([sharedHidden, sharedHidden]),
      sameMapOwnTag: expectRejected([taggedMap(1), taggedMap(1)]),
      sameMapEntryTag: expectRejected([taggedEntryMap(1), taggedEntryMap(1)]),
      sameCycles: expectRejected([cyclicA(), cyclicA()]),
      sameSharedCycle: expectRejected([sharedCyclic, sharedCyclic]),
      sameAliasing: expectRejected([sameRefAliased(), sameRefAliased()]),
      sameSharedAlias: expectRejected([sharedAliased, sharedAliased]),
    };
  },
  spec: ["evidence.runtime.duplicate-only"],
  want: () => ({
    primitive: true,
    date: true,
    map: true,
    set: true,
    regex: true,
    url: true,
    params: true,
    typedArray: true,
    resizableUint8TrackingDup: true,
    resizableUint8FixedDup: true,
    resizableDataViewTrackingDup: true,
    resizableDataViewFixedDup: true,
    oobDataViewFixedDup: true,
    oobDataViewTrackingDup: true,
    oobUint8FixedDup: true,
    oobUint8TrackingDup: true,
    growableUint8TrackingDup: true,
    growableUint8FixedDup: true,
    ordinaryFixedBufferDup: true,
    sharedDateRef: true,
    sharedHiddenRef: true,
    sameMapOwnTag: true,
    sameMapEntryTag: true,
    sameCycles: true,
    sameSharedCycle: true,
    sameAliasing: true,
    sameSharedAlias: true,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "serializes close after timed-out lease before opening next boundary",
  run: async () => {
    const events: string[] = [];
    let resolveFirst: ((w: { readonly id: number }) => void) | undefined;
    let releaseClose: (() => void) | undefined;
    let openCount = 0;
    const target = mintRuntimeBoundary({
      close: async (world: { readonly id: number }) => {
        events.push(`close${world.id}:start`);
        if (world.id === 1) await new Promise<void>((resolve) => { releaseClose = resolve; });
        events.push(`close${world.id}:end`);
      },
      kind: "close-barrier-after-timeout",
      open: () => {
        openCount += 1;
        const id = openCount;
        events.push(`open${id}:start`);
        if (id === 1) return new Promise<{ readonly id: number }>((resolve) => { resolveFirst = resolve; });
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "close-barrier-after-timeout");
    const lease1 = enterBoundary(ctrl);
    await Promise.resolve();
    const leaving1 = leaveBoundary(ctrl, lease1);
    events.push("leave1");
    resolveFirst?.({ id: 1 });
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    const lease2 = enterBoundary(ctrl);
    events.push("enter2");
    releaseClose?.();
    await leaving1;
    await lease2.ready;
    await leaveBoundary(ctrl, lease2);
    return { events, openCount };
  },
  spec: ["evidence.runtime.close-barrier"],
  want: () => ({ events: ["open1:start", "leave1", "close1:start", "enter2", "close1:end", "open2:start", "close2:start", "close2:end"], openCount: 2 }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "waits for all overlapping closing barriers before opening a queued span",
  run: async () => {
    const events: string[] = [];
    let resolveOpen1: ((w: { readonly id: number }) => void) | undefined;
    let releaseClose1: (() => void) | undefined;
    let releaseClose2: (() => void) | undefined;
    let openCount = 0;
    const target = mintRuntimeBoundary({
      close: async (world: { readonly id: number }) => {
        events.push(`close${world.id}:start`);
        if (world.id === 1) {
          await new Promise<void>((resolve) => { releaseClose1 = resolve; });
        } else if (world.id === 2) {
          await new Promise<void>((resolve) => { releaseClose2 = resolve; });
        }
        events.push(`close${world.id}:end`);
      },
      kind: "overlapping-close-barriers",
      open: () => {
        openCount += 1;
        const id = openCount;
        events.push(`open${id}:start`);
        if (id === 1) {
          return new Promise<{ readonly id: number }>((resolve) => { resolveOpen1 = resolve; });
        }
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "overlapping-close-barriers");

    const lease1 = enterBoundary(ctrl);
    await Promise.resolve();
    const leaving1 = leaveBoundary(ctrl, lease1);

    const lease2 = enterBoundary(ctrl);
    await lease2.ready;
    const leaving2 = leaveBoundary(ctrl, lease2);
    for (let i = 0; i < 4; i += 1) await Promise.resolve();

    const lease3 = enterBoundary(ctrl);
    resolveOpen1?.({ id: 1 });
    for (let i = 0; i < 6; i += 1) await Promise.resolve();

    releaseClose2?.();
    await leaving2;
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    const open3StartedBeforeClose1End = events.includes("open3:start");

    releaseClose1?.();
    await leaving1;
    const world3 = await lease3.ready;
    await leaveBoundary(ctrl, lease3);

    return {
      events,
      open3StartedBeforeClose1End,
      openCount,
      world3Id: world3.id,
    };
  },
  spec: ["evidence.runtime.close-barrier-overlap"],
  want: () => ({
    events: [
      "open1:start",
      "open2:start",
      "close2:start",
      "close1:start",
      "close2:end",
      "close1:end",
      "open3:start",
      "close3:start",
      "close3:end",
    ],
    open3StartedBeforeClose1End: false,
    openCount: 3,
    world3Id: 3,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "skips open when a queued span is abandoned while waiting on a second closing barrier",
  run: async () => {
    const events: string[] = [];
    let resolveOpen1: ((w: { readonly id: number }) => void) | undefined;
    let releaseClose1: (() => void) | undefined;
    let releaseClose2: (() => void) | undefined;
    let openCount = 0;
    const target = mintRuntimeBoundary({
      close: async (world: { readonly id: number }) => {
        events.push(`close${world.id}:start`);
        if (world.id === 1) {
          await new Promise<void>((resolve) => { releaseClose1 = resolve; });
        } else if (world.id === 2) {
          await new Promise<void>((resolve) => { releaseClose2 = resolve; });
        }
        events.push(`close${world.id}:end`);
      },
      kind: "abandoned-overlapping-close-barriers",
      open: () => {
        openCount += 1;
        const id = openCount;
        events.push(`open${id}:start`);
        if (id === 1) {
          return new Promise<{ readonly id: number }>((resolve) => { resolveOpen1 = resolve; });
        }
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "abandoned-overlapping-close-barriers");

    const lease1 = enterBoundary(ctrl);
    await Promise.resolve();
    const leaving1 = leaveBoundary(ctrl, lease1);

    const lease2 = enterBoundary(ctrl);
    await lease2.ready;
    const leaving2 = leaveBoundary(ctrl, lease2);
    for (let i = 0; i < 4; i += 1) await Promise.resolve();

    const lease3 = enterBoundary(ctrl);
    resolveOpen1?.({ id: 1 });
    for (let i = 0; i < 6; i += 1) await Promise.resolve();

    releaseClose2?.();
    await leaving2;
    for (let i = 0; i < 6; i += 1) await Promise.resolve();

    await leaveBoundary(ctrl, lease3);
    const lease3Abandoned = lease3.span.abandoned;

    releaseClose1?.();
    await leaving1;
    await lease3.ready;

    const lease4 = enterBoundary(ctrl);
    const world4 = await lease4.ready;
    await leaveBoundary(ctrl, lease4);

    return {
      events,
      lease3Abandoned,
      openCount,
      world4Id: world4.id,
    };
  },
  spec: ["evidence.runtime.close-barrier-abandoned"],
  want: () => ({
    events: [
      "open1:start",
      "open2:start",
      "close2:start",
      "close1:start",
      "close2:end",
      "close1:end",
      "open3:start",
      "close3:start",
      "close3:end",
    ],
    lease3Abandoned: true,
    openCount: 3,
    world4Id: 3,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  name: "skips open when a late closing barrier appears before an initially unqueued span begins and its lease leaves during close",
  run: async () => {
    const events: string[] = [];
    let resolveOpen1: ((w: { readonly id: number }) => void) | undefined;
    let releaseClose1: (() => void) | undefined;
    let openCount = 0;
    const target = mintRuntimeBoundary({
      close: async (world: { readonly id: number }) => {
        events.push(`close${world.id}:start`);
        if (world.id === 1) {
          await new Promise<void>((resolve) => {
            releaseClose1 = resolve;
          });
        }
        events.push(`close${world.id}:end`);
      },
      kind: "late-barrier-initially-unqueued-abandoned",
      open: (signal) => {
        openCount += 1;
        const id = openCount;
        events.push(`open${id}:start:${signal.aborted ? "aborted" : "active"}`);
        if (id === 1) {
          return new Promise<{ readonly id: number }>((resolve) => {
            resolveOpen1 = resolve;
          });
        }
        return Promise.resolve({ id });
      },
    });
    const ctrl = getController(target, "late-barrier-initially-unqueued-abandoned");

    const leaseA = enterBoundary(ctrl);
    await Promise.resolve();
    const leavingA = leaveBoundary(ctrl, leaseA);

    resolveOpen1?.({ id: 1 });
    await Promise.resolve();
    const barriersAtBEnter = ctrl.closingBarriers.size;

    const leaseB = enterBoundary(ctrl);
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    const openCountBeforeBLeave = openCount;
    const bStateWhileWaiting = leaseB.span.state;

    await leaveBoundary(ctrl, leaseB);
    const bAbandoned = leaseB.span.abandoned;

    const leaseC = enterBoundary(ctrl);
    releaseClose1?.();
    await leavingA;
    await leaseB.ready;
    const worldC = await leaseC.ready;
    await leaveBoundary(ctrl, leaseC);

    return {
      bAbandoned,
      bStateWhileWaiting,
      barriersAtBEnter,
      events,
      openCount,
      openCountBeforeBLeave,
      worldCId: worldC.id,
    };
  },
  spec: ["evidence.runtime.late-barrier-abandoned"],
  want: () => ({
    bAbandoned: true,
    bStateWhileWaiting: "queued",
    barriersAtBEnter: 0,
    events: [
      "open1:start:active",
      "close1:start",
      "close1:end",
      "open2:start:active",
      "close2:start",
      "close2:end",
    ],
    openCount: 2,
    openCountBeforeBLeave: 1,
    worldCId: 2,
  }),
});

property({
  cases: [
    {
      runCountKey: "eagerPropertyCasesRunCalls",
      testName: "eager want validation suppresses rejected promise in property cases without invoking async run",
      wantCountKey: "eagerPropertyCasesWantCalls",
    },
    {
      runCountKey: "eagerPropertyArbRunCalls",
      testName: "eager want validation suppresses rejected promise in property arb without invoking async run",
      wantCountKey: "eagerPropertyArbWantCalls",
    },
    {
      runCountKey: "eagerScenarioSingleRunCalls",
      testName: "eager want validation suppresses rejected promise in scenario single without invoking delayed run",
      wantCountKey: "eagerScenarioSingleWantCalls",
    },
    {
      runCountKey: "eagerScenarioCasesRunCalls",
      testName: "eager want validation suppresses rejected promise in scenario cases without invoking delayed run",
      wantCountKey: "eagerScenarioCasesWantCalls",
    },
    {
      runCountKey: "eagerScenarioArbRunCalls",
      testName: "eager want validation suppresses rejected promise in scenario arb without invoking delayed run",
      wantCountKey: "eagerScenarioArbWantCalls",
    },
    {
      runCountKey: "eagerScenarioNestedRunCalls",
      testName: "eager want validation suppresses nested rejected promises in scenario single without invoking delayed run",
      wantCountKey: "eagerScenarioNestedWantCalls",
    },
  ],
  name: "eagerly validates rejected want() promises before invoking run() without unhandled rejections",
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
      hasExpectedError: output.includes("TypeError: want() must be synchronous"),
      hasShrunk: output.includes("Shrunk") || output.includes("Property failed after"),
      hasUnhandled:
        output.includes("Unhandled Rejection") || output.includes("Unhandled Errors"),
      runCalls: counts[entry.runCountKey] ?? -1,
      wantCalls: counts[entry.wantCountKey] ?? -1,
    };
  },
  spec: ["evidence.runtime.eager-want-validation"],
  timeout: 30_000,
  want: () => ({
    exitZero: false,
    hasExpectedError: true,
    hasShrunk: false,
    hasUnhandled: false,
    runCalls: 0,
    wantCalls: 1,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  cases: [
    "assertValidEvidence-object",
    "assertValidEvidence-containers",
    "assertEvidenceEqual-nested-actual",
    "assertEvidenceEqual-nested-expected",
  ] as const,
  name: "suppresses all nested rejected thenables in assertValidEvidence and assertEvidenceEqual",
  run: async (_world, mode) => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      let caught: unknown;
      try {
        if (mode === "assertValidEvidence-object") {
          assertValidEvidence(
            {
              a: Promise.reject(new Error("nested-a")),
              b: Promise.reject(new Error("nested-b")),
            },
            "want"
          );
        } else if (mode === "assertValidEvidence-containers") {
          assertValidEvidence(
            {
              arr: [Promise.reject(new Error("arr-1")), Promise.reject(new Error("arr-2"))],
              map: new Map<unknown, unknown>([
                [Promise.reject(new Error("map-k")), Promise.reject(new Error("map-v"))],
              ]),
              set: new Set<unknown>([
                Promise.reject(new Error("set-1")),
                Promise.reject(new Error("set-2")),
              ]),
            },
            "run"
          );
        } else if (mode === "assertEvidenceEqual-nested-actual") {
          assertEvidenceEqual(
            {
              first: Promise.reject(new Error("actual-1")),
              second: Promise.reject(new Error("actual-2")),
            },
            { first: 1, second: 2 }
          );
        } else {
          assertEvidenceEqual(
            { first: 1, second: 2 },
            {
              first: Promise.reject(new Error("expected-1")),
              second: Promise.reject(new Error("expected-2")),
            }
          );
        }
      } catch (err) {
        caught = err;
      }
      await new Promise((resolve) => setImmediate(resolve));
      return {
        isTypeError: caught instanceof TypeError,
        message: caught instanceof Error ? caught.message : "",
        mode,
        unhandledCount: unhandled.length,
      };
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  },
  spec: ["evidence.runtime.nested-thenable-suppression"],
  want: (mode) => ({
    isTypeError: true,
    message:
      mode === "assertValidEvidence-object" || mode === "assertEvidenceEqual-nested-expected"
        ? "want() must be synchronous"
        : "run() must be synchronous",
    mode,
    unhandledCount: 0,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  cases: [
    "top-level-rejected-expected",
    "nested-rejected-expected",
    "throwing-then-vs-top-level-rejected-expected",
    "throwing-then-vs-nested-rejected-expected",
  ] as const,
  name: "suppresses rejected expected promises before materializing a throwing getter on actual",
  run: async (_world, mode) => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      let reads = 0;
      const actualWithThrowingGetter =
        mode === "throwing-then-vs-top-level-rejected-expected" ||
        mode === "throwing-then-vs-nested-rejected-expected"
          ? {
              get then(): unknown {
                reads += 1;
                throw new Error("actual then getter boom");
              },
            }
          : {
              get boom(): number {
                reads += 1;
                throw new Error("actual getter boom");
              },
            };
      const expected =
        mode === "top-level-rejected-expected" ||
        mode === "throwing-then-vs-top-level-rejected-expected"
          ? Promise.reject(new Error("expected top-level rejection"))
          : {
              a: Promise.reject(new Error("expected nested rejection 1")),
              b: Promise.reject(new Error("expected nested rejection 2")),
            };
      let caught: unknown;
      try {
        assertEvidenceEqual(actualWithThrowingGetter, expected);
      } catch (err) {
        caught = err;
      }
      await new Promise((resolve) => setImmediate(resolve));
      return {
        message: caught instanceof Error ? caught.message : "",
        mode,
        reads,
        unhandledCount: unhandled.length,
      };
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  },
  spec: ["evidence.runtime.throwing-getter-suppression"],
  want: (mode) => ({
    message:
      mode === "throwing-then-vs-top-level-rejected-expected" ||
      mode === "throwing-then-vs-nested-rejected-expected"
        ? "actual then getter boom"
        : "actual getter boom",
    mode,
    reads: 1,
    unhandledCount: 0,
  }),
});

scenario({
  boundary: lifecycleCheckBoundary,
  cases: ["actual-nested", "expected-nested"] as const,
  name: "rejects one-shot nested thenable without re-reading then getter or false green",
  run: async (_world, side) => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      let reads = 0;
      let calls = 0;
      const nested = {
        get then(): unknown {
          reads += 1;
          return reads === 1
            ? (_resolve: unknown, reject: (reason: unknown) => void) => {
                calls += 1;
                reject(new Error("synthetic"));
              }
            : 7;
        },
        value: "nested ordinary",
      };
      const ordinary = { nested: { then: 7, value: "nested ordinary" } };
      let caught: unknown;
      try {
        if (side === "actual-nested") {
          assertEvidenceEqual({ nested }, ordinary);
        } else {
          assertEvidenceEqual(ordinary, { nested });
        }
      } catch (err) {
        caught = err;
      }
      await new Promise((resolve) => setImmediate(resolve));
      return {
        calls,
        isTypeError: caught instanceof TypeError,
        message: caught instanceof Error ? caught.message : "",
        reads,
        side,
        unhandledCount: unhandled.length,
      };
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  },
  spec: ["evidence.runtime.nested-thenable-single-read"],
  want: (side) => ({
    calls: 1,
    isTypeError: true,
    message: side === "actual-nested" ? "run() must be synchronous" : "want() must be synchronous",
    reads: 1,
    side,
    unhandledCount: 0,
  }),
});

property({
  cases: ["actual-top", "actual-nested", "expected-top", "expected-nested"] as const,
  name: "reads ordinary non-thenable then getters exactly once during assertEvidenceEqual",
  run: (mode) => {
    let n = 0;
    const makeOrdinary = (): { readonly then: number; readonly value: string } => ({
      get then(): number {
        n += 1;
        return n;
      },
      value: "ordinary",
    });
    const plain = { then: 1, value: "ordinary" };
    if (mode === "actual-top") {
      assertEvidenceEqual(makeOrdinary(), plain);
    } else if (mode === "actual-nested") {
      assertEvidenceEqual({ nested: makeOrdinary() }, { nested: plain });
    } else if (mode === "expected-top") {
      assertEvidenceEqual(plain, makeOrdinary());
    } else {
      assertEvidenceEqual({ nested: plain }, { nested: makeOrdinary() });
    }
    return { mode, reads: n };
  },
  spec: ["evidence.runtime.ordinary-then-getter-single-read"],
  want: (mode) => ({ mode, reads: 1 }),
});

property({
  cases: [1, 2] as const,
  name: "reads ordinary non-thenable then getter in want() once through property()",
  run: (id) => ({ id, then: 1, value: "ordinary" }),
  spec: ["evidence.runtime.ordinary-then-getter-single-read"],
  want: (id) => {
    let n = 0;
    return {
      id,
      get then(): number {
        n += 1;
        return n;
      },
      value: "ordinary",
    };
  },
});

scenario({
  boundary: lifecycleCheckBoundary,
  cases: [
    "want-top-then-first",
    "want-top-bad-first",
    "want-nested-then-with-sibling-bad",
    "equal-actual-top-with-rejected-expected",
    "equal-expected-top",
  ] as const,
  name: "preserves SyncOnlyError without invoking unrelated getters while suppressing data-descriptor rejections",
  run: async (_world, mode) => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      let thenReads = 0;
      let thenCalls = 0;
      let badReads = 0;
      const makeTopThenable = (badFirst: boolean): Record<string, unknown> => {
        const obj: Record<string, unknown> = {};
        const defineBad = (): void => {
          Object.defineProperty(obj, "bad", {
            enumerable: true,
            get() {
              badReads += 1;
              throw new Error("unrelated getter boom");
            },
          });
        };
        const defineThen = (): void => {
          Object.defineProperty(obj, "then", {
            enumerable: true,
            get() {
              thenReads += 1;
              return (_resolve: unknown, reject: (reason: unknown) => void) => {
                thenCalls += 1;
                reject(new Error("thenable rejection"));
              };
            },
          });
        };
        if (badFirst) {
          defineBad();
          defineThen();
        } else {
          defineThen();
          defineBad();
        }
        obj.nested = Promise.reject(new Error("nested data rejection"));
        return obj;
      };

      let caught: unknown;
      try {
        if (mode === "want-top-then-first") {
          assertSyncWantValue(makeTopThenable(false));
        } else if (mode === "want-top-bad-first") {
          assertSyncWantValue(makeTopThenable(true));
        } else if (mode === "want-nested-then-with-sibling-bad") {
          assertSyncWantValue({
            first: makeTopThenable(true),
            get siblingBad(): number {
              badReads += 1;
              throw new Error("sibling getter boom");
            },
            trailing: Promise.reject(new Error("trailing data rejection")),
          });
        } else if (mode === "equal-actual-top-with-rejected-expected") {
          assertEvidenceEqual(
            makeTopThenable(false),
            Promise.reject(new Error("expected top rejection"))
          );
        } else {
          assertEvidenceEqual({ ok: true }, makeTopThenable(true));
        }
      } catch (err) {
        caught = err;
      }
      await new Promise((resolve) => setImmediate(resolve));
      return {
        badReads,
        isSyncOnlyError: caught instanceof SyncOnlyError,
        message: caught instanceof Error ? caught.message : "",
        mode,
        thenCalls,
        thenReads,
        unhandledCount: unhandled.length,
      };
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  },
  spec: ["evidence.runtime.async-invalid-skip-unrelated-getters"],
  want: (mode) => ({
    badReads: 0,
    isSyncOnlyError: true,
    message:
      mode === "equal-actual-top-with-rejected-expected"
        ? "run() must be synchronous"
        : "want() must be synchronous",
    mode,
    thenCalls: 1,
    thenReads: 1,
    unhandledCount: 0,
  }),
});
