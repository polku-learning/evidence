import { spawnSync } from "node:child_process";
import path from "node:path";

import { enterBoundary, getController, leaveBoundary } from "../src/boundary-store.js";
import { assertEvidenceEqual, assertValidEvidence, stableKey } from "../src/compare.js";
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
    reads: 2,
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
