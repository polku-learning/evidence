import {
  arb,
  property,
  scenario,
  type Evidence,
  type Immutable,
  type NoExtraKeys,
  type PropertyOptions,
  type RuntimeBoundary,
  type ScenarioOptions,
  type SpecId,
  type SyncOnly,
  type WantBase,
} from "@polku/evidence";
import {
  mintRuntimeBoundary,
  type BoundaryOptions,
  type RuntimeBoundary as HarnessRuntimeBoundary,
  type ValidSpec,
} from "@polku/evidence/harness";
import {
  walk,
  type DomExpect,
  type Evidence as PlaywrightEvidence,
  type Immutable as PlaywrightImmutable,
  type NoExtraKeys as PlaywrightNoExtraKeys,
  type SyncOnly as PlaywrightSyncOnly,
  type WalkOptions,
  type WantBase as PlaywrightWantBase,
} from "@polku/evidence/playwright";

export type CheckHelperExports = {
  readonly ev: Evidence<{ readonly a: 1 }>;
  readonly imm: Immutable<{ a: number }>;
  readonly noExtra: NoExtraKeys<{ readonly a: 1 }, { readonly a: 1 }>;
  readonly pwEv: PlaywrightEvidence<{ readonly a: 1 }>;
  readonly pwImm: PlaywrightImmutable<{ a: number }>;
  readonly pwNoExtra: PlaywrightNoExtraKeys<{ readonly a: 1 }, { readonly a: 1 }>;
  readonly pwSync: PlaywrightSyncOnly<{ readonly a: 1 }>;
  readonly pwWant: PlaywrightWantBase<{ readonly a: 1 }>;
  readonly sync: SyncOnly<{ readonly a: 1 }>;
  readonly want: WantBase<{ readonly a: 1 }>;
};

export const createOptionalBoundary = <K extends string, W>(
  kind: K & ValidSpec<K>,
  open: () => W | Promise<W>,
  close?: ((world: Awaited<W>) => void | Promise<void>) | undefined
): RuntimeBoundary<K, Awaited<W>> => {
  const opts: BoundaryOptions<K, W> = { close, kind, open };
  const token: HarnessRuntimeBoundary<K, Awaited<W>> = mintRuntimeBoundary(opts);
  return token;
};

export const wrappedProperty = <X, const R, const E extends WantBase<R>>(
  options: PropertyOptions<SpecId, X, R, E>
): void => {
  property<X, R, E>({
    ...options,
    seed: options.seed,
    timeout: options.timeout,
  });
};

export const wrappedScenario = <W, const R, const E extends WantBase<R>, X = void>(
  options: ScenarioOptions<SpecId, W, X, R, E>
): void => {
  scenario<W, R, E, X>({
    ...options,
    seed: options.seed,
    timeout: options.timeout,
  });
};

export const wrappedWalk = <const R, const E extends PlaywrightWantBase<R>, X = void>(
  options: WalkOptions<R, E, X>
): void => {
  walk<R, E, X>({
    ...options,
    timeout: options.timeout,
  });
};

export const callDomWithOptionalMessage = (
  dom: DomExpect,
  page: Parameters<DomExpect>[0],
  message?: string | undefined
): ReturnType<DomExpect> => dom(page, { message });

export const exerciseUndefinedOptionals = (): void => {
  const boundary = mintRuntimeBoundary({
    close: undefined,
    kind: "strict-consumer",
    open: () => ({ ready: true }),
  });

  property({
    arb: arb.integer(),
    name: "property accepts explicit undefined seed and timeout",
    run: (n) => ({ n }),
    seed: undefined,
    spec: ["consumer.prop"],
    timeout: undefined,
    want: (n) => ({ n }),
  });

  scenario({
    arb: arb.integer(),
    boundary,
    name: "scenario accepts explicit undefined seed and timeout",
    run: async (world, n) => ({ n, ready: world.ready }),
    seed: undefined,
    spec: ["consumer.scenario"],
    timeout: undefined,
    want: (n) => ({ n, ready: true }),
  });

  walk({
    name: "walk accepts explicit undefined timeout and dom message",
    run: async ({ dom, page }) => {
      await dom(page, undefined).toHaveURL(/example/u);
      await dom(page, { message: undefined }).toHaveURL(/example/u);
      await dom(page, { message: "expected url" }).toHaveURL(/example/u);
      await dom(page, "expected url").toHaveURL(/example/u);
      return { ok: 1 };
    },
    spec: ["consumer.walk"],
    timeout: undefined,
    want: () => ({ ok: 1 }),
  });
};
