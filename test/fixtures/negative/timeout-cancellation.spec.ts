import { afterAll, describe } from "vitest";
import { mintRuntimeBoundary } from "../../../src/harness.js";
import { arb, property, scenario } from "../../../src/index.js";

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

const busyWait = (ms: number): void => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // intentional synchronous busy-wait
  }
};

const makeTrackedBoundary = (label: string) => {
  let closed = false;
  let totalCalls = 0;
  let postCloseCalls = 0;
  const boundary = mintRuntimeBoundary({
    close: async () => {
      closed = true;
      await sleep(45);
      console.log(`PROBE_RESULT:${label}:${JSON.stringify({ postCloseCalls, totalCalls })}`);
    },
    kind: `tracked-${label}`,
    open: async () => ({
      record: async (delayMs: number): Promise<number> => {
        totalCalls += 1;
        if (closed) {
          postCloseCalls += 1;
        }
        await sleep(delayMs);
        return totalCalls;
      },
    }),
  });
  return boundary;
};

describe("arb-timeout", () => {
  const arbTimeoutBoundary = makeTrackedBoundary("arb-timeout");

  scenario({
    arb: arb.integer({ max: 1000, min: 1 }),
    boundary: arbTimeoutBoundary,
    name: "arb scenario timeout cancels before close",
    run: async (world, n) => {
      await world.record(25);
      return { n };
    },
    spec: ["guard.timeout.arb"],
    timeout: 80,
    want: (n) => ({ n }),
  });
});

describe("arb-shrink", () => {
  const arbShrinkBoundary = makeTrackedBoundary("arb-shrink");

  scenario({
    arb: arb.integer({ max: 1000, min: 10 }),
    boundary: arbShrinkBoundary,
    name: "arb scenario shrink cancels before close",
    run: async (world, n) => {
      await world.record(25);
      return { n: n + 1 };
    },
    spec: ["guard.timeout.arb-shrink"],
    timeout: 80,
    want: (n) => ({ n }),
  });
});

describe("cases-timeout", () => {
  const casesTimeoutBoundary = makeTrackedBoundary("cases-timeout");

  scenario({
    boundary: casesTimeoutBoundary,
    cases: ["c1", "c2", "c3", "c4", "c5"],
    name: "cases scenario timeout cancels before close",
    run: async (world, id) => {
      await world.record(30);
      return { id };
    },
    spec: ["guard.timeout.cases"],
    timeout: 80,
    want: (id) => ({ id }),
  });
});

describe("global-timeout", () => {
  const globalTimeoutBoundary = makeTrackedBoundary("global-timeout");

  scenario({
    arb: arb.integer({ max: 1000, min: 1 }),
    boundary: globalTimeoutBoundary,
    name: "arb scenario without explicit timeout cancels on vitest global testTimeout",
    run: async (world, n) => {
      await world.record(25);
      return { n };
    },
    spec: ["guard.timeout.global"],
    want: (n) => ({ n }),
  });
});

describe("top-up-timeout", () => {
  const topUpTimeoutBoundary = makeTrackedBoundary("top-up-timeout");
  let mapCalls = 0;
  let topUpCalls = 0;

  scenario({
    arb: arb.integer({ max: 100, min: 1 }).map((n) => {
      mapCalls += 1;
      return mapCalls <= 5 ? 1 : n + 100;
    }),
    boundary: topUpTimeoutBoundary,
    name: "arb scenario top-up loop cancels before close",
    run: async (world, n) => {
      topUpCalls += 1;
      await world.record(topUpCalls <= 1 ? 0 : 25);
      return { n };
    },
    spec: ["guard.timeout.top-up"],
    timeout: 90,
    want: (n) => ({ n }),
  });
});

describe("sync-arb", () => {
  let syncArbCalls = 0;
  let syncArbStart = 0;

  afterAll(() => {
    console.log(`PROBE_RESULT:sync-arb:${JSON.stringify({ calls: syncArbCalls })}`);
  });

  property({
    arb: arb.integer({ max: 10_000, min: 1 }),
    name: "slow synchronous arb property stops at timeout",
    run: (n) => {
      if (syncArbCalls === 0) syncArbStart = performance.now();
      syncArbCalls += 1;
      busyWait(5);
      if (syncArbCalls === 100) {
        console.log(`SYNC_ARB_FINISHED_ALL:100:${Math.round(performance.now() - syncArbStart)}`);
      }
      return { n };
    },
    spec: ["guard.timeout.sync-arb"],
    timeout: 50,
    want: (n) => ({ n }),
  });
});

describe("sync-cases", () => {
  let syncCasesCalls = 0;

  afterAll(() => {
    console.log(`PROBE_RESULT:sync-cases:${JSON.stringify({ calls: syncCasesCalls })}`);
  });

  property({
    cases: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
    name: "slow synchronous cases property stops at timeout",
    run: (n) => {
      syncCasesCalls += 1;
      busyWait(10);
      if (syncCasesCalls === 20) {
        console.log("SYNC_CASES_FINISHED_ALL:20");
      }
      return { n };
    },
    spec: ["guard.timeout.sync-cases"],
    timeout: 50,
    want: (n) => ({ n }),
  });
});

describe("slow-open-timeout", () => {
  let openCalls = 0;
  let closeCalls = 0;
  let runCalls = 0;

  const slowOpenBoundary = mintRuntimeBoundary({
    close: async () => {
      closeCalls += 1;
    },
    kind: "slow-open-timeout",
    open: async () => {
      openCalls += 1;
      const call = openCalls;
      if (call > 1) {
        throw new Error("orphan-open-2-rejected");
      }
      await sleep(110);
      return { call };
    },
  });

  afterAll(async () => {
    await sleep(20);
    console.log(`PROBE_RESULT:slow-open-timeout:${JSON.stringify({ closeCalls, openCalls, runCalls })}`);
  });

  scenario({
    boundary: slowOpenBoundary,
    name: "slow open exceeding timeout does not open orphan span",
    run: async (world) => {
      runCalls += 1;
      return { call: world.call };
    },
    spec: ["guard.timeout.slow-open"],
    timeout: 80,
    want: () => ({ call: 1 }),
  });
});

describe("slow-open-reject-timeout", () => {
  let openCalls = 0;
  let closeCalls = 0;
  let runCalls = 0;

  const slowRejectBoundary = mintRuntimeBoundary({
    close: async () => {
      closeCalls += 1;
    },
    kind: "slow-open-reject-timeout",
    open: async () => {
      openCalls += 1;
      await sleep(110);
      throw new Error("slow-open-rejected");
    },
  });

  afterAll(async () => {
    await sleep(20);
    console.log(`PROBE_RESULT:slow-open-reject-timeout:${JSON.stringify({ closeCalls, openCalls, runCalls })}`);
  });

  scenario({
    boundary: slowRejectBoundary,
    name: "slow rejecting open exceeding timeout finishes without unhandled rejection",
    run: async () => {
      runCalls += 1;
      return { ok: 1 };
    },
    spec: ["guard.timeout.slow-open-reject"],
    timeout: 80,
    want: () => ({ ok: 1 }),
  });
});

describe("sync-unrelated-error", () => {
  let calls = 0;

  afterAll(() => {
    console.log(`PROBE_RESULT:sync-unrelated-error:${JSON.stringify({ calls })}`);
  });

  property({
    cases: [1, 2, 3, 4],
    name: "sync property throwing unrelated error before timeout",
    run: (n) => {
      calls += 1;
      if (n === 1) throw new Error("unrelated-fixture-boom");
      return { n };
    },
    spec: ["guard.timeout.sync-unrelated"],
    timeout: 50,
    want: (n) => ({ n }),
  });
});

describe("inflight-read-then-write", () => {
  const events: string[] = [];
  let closed = false;
  let signalAbortedOnResume = false;

  const boundary = mintRuntimeBoundary({
    close: async () => {
      closed = true;
      events.push("close");
      await sleep(100);
      console.log(
        `PROBE_RESULT:inflight-read-then-write:${JSON.stringify({ events, signalAbortedOnResume })}`
      );
    },
    kind: "inflight-read-then-write",
    open: (boundarySignal) => ({
      readSlow: async () => {
        events.push("read:start");
        await sleep(70);
        events.push("read:end");
      },
      write: async () => {
        if (boundarySignal.aborted) {
          events.push("write:blocked-by-boundary");
          return;
        }
        events.push(closed ? "write:after-close" : "write:ok");
      },
    }),
  });

  scenario({
    boundary,
    cases: [1],
    name: "timed out async scenario aborts run signal before post-close write",
    run: async (world, _x, signal) => {
      await world.readSlow();
      signalAbortedOnResume = signal.aborted;
      if (signal.aborted) {
        events.push("write:skipped-by-run-signal");
        return { ok: 1 };
      }
      await world.write();
      return { ok: 1 };
    },
    spec: ["guard.timeout.inflight-run-signal"],
    timeout: 30,
    want: () => ({ ok: 1 }),
  });
});

describe("inflight-world-signal", () => {
  const events: string[] = [];
  let closed = false;

  const boundary = mintRuntimeBoundary({
    close: async () => {
      closed = true;
      events.push("close");
      await sleep(100);
      console.log(`PROBE_RESULT:inflight-world-signal:${JSON.stringify({ events })}`);
    },
    kind: "inflight-world-signal",
    open: (boundarySignal) => ({
      readSlow: async () => {
        events.push("read:start");
        await sleep(70);
        events.push("read:end");
      },
      write: async () => {
        if (boundarySignal.aborted) {
          events.push("write:blocked-by-boundary");
          return;
        }
        events.push(closed ? "write:after-close" : "write:ok");
      },
    }),
  });

  scenario({
    boundary,
    cases: [1],
    name: "timed out async scenario aborts boundary signal before close so abandoned write is blocked",
    run: async (world) => {
      await world.readSlow();
      await world.write();
      return { ok: 1 };
    },
    spec: ["guard.timeout.inflight-world-signal"],
    timeout: 30,
    want: () => ({ ok: 1 }),
  });
});

describe("inflight-control-success", () => {
  const events: string[] = [];
  let closed = false;

  const boundary = mintRuntimeBoundary({
    close: async () => {
      closed = true;
      events.push("close");
      await sleep(100);
      process.stdout.write(`PROBE_RESULT:inflight-control-success:${JSON.stringify({ events })}\n`);
    },
    kind: "inflight-control-success",
    open: (boundarySignal) => ({
      readSlow: async () => {
        events.push("read:start");
        await sleep(10);
        events.push("read:end");
      },
      write: async () => {
        if (boundarySignal.aborted) {
          events.push("write:blocked-by-boundary");
          return;
        }
        events.push(closed ? "write:after-close" : "write:ok");
      },
    }),
  });

  scenario({
    boundary,
    cases: [1],
    name: "normal async scenario completes read and write before close",
    run: async (world, _x, signal) => {
      await world.readSlow();
      if (!signal.aborted) {
        await world.write();
      }
      return { ok: 1 };
    },
    spec: ["guard.timeout.inflight-control"],
    timeout: 500,
    want: () => ({ ok: 1 }),
  });
});
