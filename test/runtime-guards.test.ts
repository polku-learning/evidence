import { spawnSync } from "node:child_process";
import path from "node:path";
import { beforeAll, describe } from "vitest";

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
    await enterBoundary(ctrl);
    const leaving1 = leaveBoundary(ctrl);
    await Promise.resolve();
    const enter2a = enterBoundary(ctrl);
    const enter2b = enterBoundary(ctrl);
    await Promise.resolve();
    await Promise.resolve();
    const eventsWhileClosing = [...events];
    releaseClose1?.();
    await leaving1;
    const [w2a, w2b] = await Promise.all([enter2a, enter2b]);
    await leaveBoundary(ctrl);
    await leaveBoundary(ctrl);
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
    await enterBoundary(ctrl);
    const leaving1 = leaveBoundary(ctrl).then(
      () => "ok",
      (err: unknown) => (err instanceof Error ? err.message : String(err))
    );
    await Promise.resolve();
    const enter2 = enterBoundary(ctrl);
    await Promise.resolve();
    const openedBeforeReject = nextId;
    rejectClose1?.(new Error("async-close-boom"));
    const leave1Outcome = await leaving1;
    const w2 = await enter2;

    const leaving2 = leaveBoundary(ctrl).then(
      () => "ok",
      (err: unknown) => (err instanceof Error ? err.message : String(err))
    );
    const enter3 = enterBoundary(ctrl);
    const leave2Outcome = await leaving2;
    const w3 = await enter3;
    await leaveBoundary(ctrl);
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
  name: "preserves newer closing barrier when span 2 enters and leaves while span 1 is still closing",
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
    await enterBoundary(ctrl);
    const leaving1 = leaveBoundary(ctrl);
    await closeStarted.get(1);
    const enter2 = enterBoundary(ctrl);
    const leaving2 = leaveBoundary(ctrl);
    const enter3 = enterBoundary(ctrl);
    closeResolvers.get(1)?.();
    await leaving1;
    await enter2;
    await closeStarted.get(2);
    const eventsBeforeClose2 = [...events];
    closeResolvers.get(2)?.();
    await leaving2;
    const w3 = await enter3;
    await leaveBoundary(ctrl);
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
      "close:start:2",
    ],
    finalEvents: [
      "open:1",
      "close:start:1",
      "close:end:1",
      "open:2",
      "close:start:2",
      "close:end:2",
      "open:3",
      "close:start:3",
      "close:end:3",
    ],
    hasClosingAfter: false,
    w3Id: 3,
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
    const w1 = await enterBoundary(ctrl);
    const leaving1 = leaveBoundary(ctrl);
    const w2 = await enterBoundary(ctrl);
    await leaving1;
    await leaveBoundary(ctrl);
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
