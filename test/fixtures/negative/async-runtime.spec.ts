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
let eagerPropertyCasesWantCalls = 0;
let eagerPropertyCasesRunCalls = 0;
let eagerPropertyArbWantCalls = 0;
let eagerPropertyArbRunCalls = 0;
let eagerScenarioSingleWantCalls = 0;
let eagerScenarioSingleRunCalls = 0;
let eagerScenarioCasesWantCalls = 0;
let eagerScenarioCasesRunCalls = 0;
let eagerScenarioArbWantCalls = 0;
let eagerScenarioArbRunCalls = 0;
let eagerScenarioNestedWantCalls = 0;
let eagerScenarioNestedRunCalls = 0;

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
      eagerPropertyArbRunCalls,
      eagerPropertyArbWantCalls,
      eagerPropertyCasesRunCalls,
      eagerPropertyCasesWantCalls,
      eagerScenarioArbRunCalls,
      eagerScenarioArbWantCalls,
      eagerScenarioCasesRunCalls,
      eagerScenarioCasesWantCalls,
      eagerScenarioNestedRunCalls,
      eagerScenarioNestedWantCalls,
      eagerScenarioSingleRunCalls,
      eagerScenarioSingleWantCalls,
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

property({
  cases: [1, 2],
  name: "eager want validation suppresses rejected promise in property cases without invoking async run",
  run: (async (n: number) => {
    eagerPropertyCasesRunCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { value: n };
  }) as unknown as (n: number) => { readonly value: number },
  spec: ["guard.async.eager-property-cases"],
  want: ((n: number) => {
    eagerPropertyCasesWantCalls += 1;
    return Promise.reject(new Error(`property cases want boom ${n}`));
  }) as unknown as (n: number) => { readonly value: number },
});

property({
  arb: arb.integer({ min: 1, max: 1000 }),
  name: "eager want validation suppresses rejected promise in property arb without invoking async run",
  run: (async (n: number) => {
    eagerPropertyArbRunCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { value: n };
  }) as unknown as (n: number) => { readonly value: number },
  seed: 42,
  spec: ["guard.async.eager-property-arb"],
  want: ((n: number) => {
    eagerPropertyArbWantCalls += 1;
    return Promise.reject(new Error(`property arb want boom ${n}`));
  }) as unknown as (n: number) => { readonly value: number },
});

scenario({
  boundary: b,
  name: "eager want validation suppresses rejected promise in scenario single without invoking delayed run",
  run: async () => {
    eagerScenarioSingleRunCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { value: 1 };
  },
  spec: ["guard.async.eager-scenario-single"],
  want: (() => {
    eagerScenarioSingleWantCalls += 1;
    return Promise.reject(new Error("scenario single want boom"));
  }) as unknown as () => { readonly value: number },
});

scenario({
  boundary: b,
  cases: [1, 2],
  name: "eager want validation suppresses rejected promise in scenario cases without invoking delayed run",
  run: async (_w, n) => {
    eagerScenarioCasesRunCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { value: n };
  },
  spec: ["guard.async.eager-scenario-cases"],
  want: ((n: number) => {
    eagerScenarioCasesWantCalls += 1;
    return Promise.reject(new Error(`scenario cases want boom ${n}`));
  }) as unknown as (n: number) => { readonly value: number },
});

scenario({
  arb: arb.integer({ min: 1, max: 1000 }),
  boundary: b,
  name: "eager want validation suppresses rejected promise in scenario arb without invoking delayed run",
  run: async (_w, n) => {
    eagerScenarioArbRunCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { value: n };
  },
  seed: 42,
  spec: ["guard.async.eager-scenario-arb"],
  want: ((n: number) => {
    eagerScenarioArbWantCalls += 1;
    return Promise.reject(new Error(`scenario arb want boom ${n}`));
  }) as unknown as (n: number) => { readonly value: number },
});

scenario({
  boundary: b,
  name: "eager want validation suppresses nested rejected promises in scenario single without invoking delayed run",
  run: async () => {
    eagerScenarioNestedRunCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { first: 1, second: 2 };
  },
  spec: ["guard.async.eager-scenario-nested"],
  want: (() => {
    eagerScenarioNestedWantCalls += 1;
    return {
      first: Promise.reject(new Error("nested want boom 1")),
      second: Promise.reject(new Error("nested want boom 2")),
    };
  }) as unknown as () => { readonly first: number; readonly second: number },
});
