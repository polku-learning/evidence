import { spawnSync } from "node:child_process";
import path from "node:path";

import { enterBoundary, getController, leaveBoundary } from "../src/boundary-store.js";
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
    const res = spawnSync(
      vitestBin,
      [
        "run",
        "--config",
        "test/fixtures/negative/vitest.fixture.config.ts",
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
    return {
      activeCountAfter: parsed.activeCountAfter,
      activeCountBefore: parsed.activeCountBefore,
      closedIds: parsed.closedIds,
      finalActiveCount: parsed.finalActiveCount,
      suite2Passed: output.includes("second suite stays isolated when first open rejects mid-run"),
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
