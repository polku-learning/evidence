import type { RuntimeBoundary } from "./types.js";

export interface BoundaryController<W = unknown> {
  abortController: AbortController | undefined;
  activeCount: number;
  readonly close: ((world: W) => void | PromiseLike<void>) | undefined;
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

export const getBoundarySignal = <W>(ctrl: BoundaryController<W>): AbortSignal => {
  ctrl.abortController ??= new AbortController();
  return ctrl.abortController.signal;
};

export const acquireBoundary = <W>(ctrl: BoundaryController<W>): Promise<W> => {
  ctrl.abortController ??= new AbortController();
  ctrl.opening ??= Promise.resolve().then(() => ctrl.open());
  return ctrl.opening;
};

export const enterBoundary = async <W>(ctrl: BoundaryController<W>): Promise<W> => {
  ctrl.activeCount += 1;
  try {
    return await acquireBoundary(ctrl);
  } catch (err) {
    if (ctrl.activeCount > 0) ctrl.activeCount -= 1;
    if (ctrl.activeCount === 0) {
      ctrl.opening = undefined;
      ctrl.abortController = undefined;
    }
    throw err;
  }
};

export const leaveBoundary = async <W>(ctrl: BoundaryController<W>): Promise<void> => {
  if (ctrl.activeCount > 0) ctrl.activeCount -= 1;
  if (ctrl.activeCount !== 0) return;
  const abortController = ctrl.abortController;
  const opening = ctrl.opening;
  ctrl.abortController = undefined;
  ctrl.opening = undefined;
  abortController?.abort(new Error("Runtime boundary closed"));
  if (!opening || !ctrl.close) return;
  const resolved = await opening.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const })
  );
  if (resolved.ok) await ctrl.close(resolved.value);
};
