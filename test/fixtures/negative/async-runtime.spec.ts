import { afterAll } from "vitest";
import { mintRuntimeBoundary } from "../../../src/harness.js";
import { arb, property, scenario } from "../../../src/index.js";

const b = mintRuntimeBoundary({ kind: "mem", open: () => ({ ok: 1 }) });

let asyncPropertyRunCalls = 0;
let asyncPropertyWantCalls = 0;
let asyncScenarioWantCalls = 0;
let throwingThenablePropertyWantCalls = 0;
let throwingThenableScenarioWantCalls = 0;
let userTypeErrorCalls = 0;
let scenarioUserTypeErrorCalls = 0;

const createThrowingThenable = (): unknown => {
  let thenAccess = 0;
  return {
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
};

afterAll(() => {
  console.log(
    `COUNTS:${JSON.stringify({
      asyncPropertyRunCalls,
      asyncPropertyWantCalls,
      asyncScenarioWantCalls,
      scenarioUserTypeErrorCalls,
      throwingThenablePropertyWantCalls,
      throwingThenableScenarioWantCalls,
      userTypeErrorCalls,
    })}`
  );
});

property({
  arb: arb.integer({ min: 1, max: 1000 }),
  name: "async run inside property aborts shrinking and suppresses rejection",
  run: (async (n: number) => {
    asyncPropertyRunCalls += 1;
    throw new Error(`async run boom ${n}`);
  }) as unknown as (n: number) => { readonly value: number },
  seed: 42,
  spec: ["guard.async.property-run"],
  want: (n) => ({ value: n }),
});

property({
  arb: arb.integer({ min: 1, max: 1000 }),
  name: "async want inside property throws TypeError without shrinking",
  run: (n) => ({ value: n }),
  seed: 42,
  spec: ["guard.async.property-want"],
  want: (async (n: number) => {
    asyncPropertyWantCalls += 1;
    throw new Error(`async property want boom ${n}`);
  }) as unknown as (n: number) => { readonly value: number },
});

scenario({
  arb: arb.integer({ min: 1, max: 1000 }),
  boundary: b,
  name: "async want inside scenario throws TypeError without shrinking",
  run: async (_w, n) => ({ value: n }),
  seed: 42,
  spec: ["guard.async.scenario-want"],
  want: (async (n: number) => {
    asyncScenarioWantCalls += 1;
    throw new Error(`async scenario want boom ${n}`);
  }) as unknown as (n: number) => { readonly value: number },
});

property({
  arb: arb.integer({ min: 1, max: 1000 }),
  name: "throwingThenable want inside property throws TypeError without shrinking",
  run: (n) => ({ value: n }),
  seed: 42,
  spec: ["guard.async.property-throwing-thenable-want"],
  want: ((_n: number) => {
    throwingThenablePropertyWantCalls += 1;
    return createThrowingThenable();
  }) as unknown as (n: number) => { readonly value: number },
});

scenario({
  arb: arb.integer({ min: 1, max: 1000 }),
  boundary: b,
  name: "throwingThenable want inside scenario throws TypeError without shrinking",
  run: async (_w, n) => ({ value: n }),
  seed: 42,
  spec: ["guard.async.scenario-throwing-thenable-want"],
  want: ((_n: number) => {
    throwingThenableScenarioWantCalls += 1;
    return createThrowingThenable();
  }) as unknown as (n: number) => { readonly value: number },
});

property({
  arb: arb.integer({ min: 1, max: 1000 }),
  name: "ordinary user TypeError inside property still shrinks",
  run: (n) => {
    userTypeErrorCalls += 1;
    if (n > 10) throw new TypeError("user type error");
    return { value: n };
  },
  seed: 42,
  spec: ["guard.async.user-type-error"],
  want: (n) => ({ value: n }),
});

scenario({
  arb: arb.integer({ min: 1, max: 1000 }),
  boundary: b,
  name: "ordinary user TypeError inside scenario still shrinks",
  run: async (_w, n) => {
    scenarioUserTypeErrorCalls += 1;
    if (n > 10) throw new TypeError("user scenario type error");
    return { value: n };
  },
  seed: 42,
  spec: ["guard.async.scenario-user-type-error"],
  want: (n) => ({ value: n }),
});
