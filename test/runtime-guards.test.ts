import { spawnSync } from "node:child_process";
import path from "node:path";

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
