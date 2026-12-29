import type { RuntimeBoundary } from "./types.js";

export interface BoundaryController<W = unknown> {
  activeCount: number;
  readonly close: ((world: W) => void | PromiseLike<void>) | undefined;
  closing: Promise<void> | undefined;
  readonly open: () => W | PromiseLike<W>;
  opening: Promise<W> | undefined;
}

const CONTROLLERS = new WeakMap<object, BoundaryController>();

export const registerBoundary = <K extends string, W>(token: RuntimeBoundary<K, W>, ctrl: BoundaryController<W>): void => {
  CONTROLLERS.set(token, ctrl as BoundaryController);
};

export const getController = <W>(boundary: RuntimeBoundary<string, W>, name: string): BoundaryController<W> => {
  const ctrl = typeof boundary === "object" && boundary !== null ? CONTROLLERS.get(boundary) : undefined;
  if (!ctrl) throw new TypeError(`scenario "${name}" requires a RuntimeBoundary from mintRuntimeBoundary()`);
  return ctrl as BoundaryController<W>;
};

export const acquireBoundary = <W>(ctrl: BoundaryController<W>): Promise<W> => {
  if (!ctrl.opening) {
    const closing = ctrl.closing;
    ctrl.opening = (closing ?? Promise.resolve()).then(() => ctrl.open());
  }
  return ctrl.opening;
};

export const enterBoundary = async <W>(ctrl: BoundaryController<W>): Promise<W> => {
  ctrl.activeCount += 1;
  try {
    return await acquireBoundary(ctrl);
  } catch (err) {
    if (ctrl.activeCount > 0) ctrl.activeCount -= 1;
    if (ctrl.activeCount === 0) ctrl.opening = undefined;
    throw err;
  }
};

export const leaveBoundary = async <W>(ctrl: BoundaryController<W>): Promise<void> => {
  if (ctrl.activeCount > 0) ctrl.activeCount -= 1;
  if (ctrl.activeCount !== 0) return;
  const opening = ctrl.opening;
  ctrl.opening = undefined;
  const close = ctrl.close;
  if (!opening || !close) return;
  const teardown = opening
    .then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const })
    )
    .then((resolved) => (resolved.ok ? close(resolved.value) : undefined));
  const barrier = teardown.then(
    () => undefined,
    () => undefined
  );
  ctrl.closing = barrier;
  try {
    await teardown;
  } finally {
    if (ctrl.closing === barrier) ctrl.closing = undefined;
  }
};
