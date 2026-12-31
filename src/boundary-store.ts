import type { RuntimeBoundary } from "./types.js";

export interface BoundarySpan<W = unknown> {
  readonly abortController: AbortController;
  activeCount: number;
  abandoned: boolean;
  closeRequested: boolean;
  readonly opening: Promise<W>;
  state: "opening" | "queued" | "rejected" | "resolved";
}

export interface BoundaryLease<W = unknown> {
  readonly abortController: AbortController;
  readonly ready: Promise<W>;
  released: boolean;
  readonly signal: AbortSignal;
  readonly span: BoundarySpan<W>;
}

export interface BoundaryController<W = unknown> {
  readonly close: ((world: W) => void | PromiseLike<void>) | undefined;
  closing: Promise<void> | undefined;
  readonly closingBarriers: Set<Promise<void>>;
  readonly open: (signal: AbortSignal) => W | PromiseLike<W>;
  span: BoundarySpan<W> | undefined;
}

const CONTROLLERS = new WeakMap<object, BoundaryController>();

const syncClosing = <W>(ctrl: BoundaryController<W>): void => {
  if (ctrl.closingBarriers.size === 0) {
    ctrl.closing = undefined;
    return;
  }
  ctrl.closing = Promise.all([...ctrl.closingBarriers]).then(() => undefined);
};

export const registerBoundary = <K extends string, W>(token: RuntimeBoundary<K, W>, ctrl: BoundaryController<W>): void => {
  CONTROLLERS.set(token, ctrl as BoundaryController);
};

export const getController = <W>(boundary: RuntimeBoundary<string, W>, name: string): BoundaryController<W> => {
  const ctrl = typeof boundary === "object" && boundary !== null ? CONTROLLERS.get(boundary) : undefined;
  if (!ctrl) throw new TypeError(`scenario "${name}" requires a RuntimeBoundary from mintRuntimeBoundary()`);
  return ctrl as BoundaryController<W>;
};

const ensureSpan = <W>(ctrl: BoundaryController<W>): BoundarySpan<W> => {
  if (!ctrl.span) {
    const hasInitialClosing = ctrl.closing !== undefined;
    const abortController = new AbortController();
    let spanRef: BoundarySpan<W> | undefined;
    const opening = (async (): Promise<W> => {
      if (hasInitialClosing) {
        while (ctrl.closing !== undefined) {
          await ctrl.closing;
          if (spanRef && (spanRef.abandoned || spanRef.state !== "queued")) {
            return undefined as W;
          }
        }
        if (spanRef) spanRef.state = "opening";
      } else {
        await Promise.resolve();
        if (spanRef?.abandoned) return undefined as W;
        while (ctrl.closing !== undefined) {
          await ctrl.closing;
          if (spanRef?.abandoned) return undefined as W;
        }
      }
      try {
        const value = await ctrl.open(abortController.signal);
        if (spanRef) spanRef.state = "resolved";
        return value;
      } catch (err) {
        if (spanRef) spanRef.state = "rejected";
        throw err;
      }
    })();
    spanRef = {
      abortController,
      abandoned: false,
      activeCount: 0,
      closeRequested: false,
      opening,
      state: hasInitialClosing ? "queued" : "opening",
    };
    ctrl.span = spanRef;
  }
  return ctrl.span;
};

const releaseSpanLease = <W>(ctrl: BoundaryController<W>, lease: BoundaryLease<W>): boolean => {
  if (lease.released) return false;
  lease.released = true;
  if (!lease.abortController.signal.aborted) {
    lease.abortController.abort(new Error("RuntimeBoundary closed"));
  }
  const { span } = lease;
  if (span.activeCount > 0) span.activeCount -= 1;
  if (span.activeCount === 0) {
    if (span.state === "queued") span.abandoned = true;
    if (ctrl.span === span) {
      ctrl.span = undefined;
    }
    if (!span.abortController.signal.aborted) {
      span.abortController.abort(new Error("RuntimeBoundary closed"));
    }
  }
  return span.activeCount === 0;
};

export const acquireBoundary = <W>(ctrl: BoundaryController<W>): Promise<W> => ensureSpan(ctrl).opening;

export const enterBoundary = <W>(ctrl: BoundaryController<W>): BoundaryLease<W> => {
  const span = ensureSpan(ctrl);
  span.activeCount += 1;
  const abortController = new AbortController();
  const signal = AbortSignal.any([abortController.signal, span.abortController.signal]);
  const lease: BoundaryLease<W> = {
    abortController,
    ready: span.opening.catch((err) => {
      releaseSpanLease(ctrl, lease);
      throw err;
    }),
    released: false,
    signal,
    span,
  };
  return lease;
};

export const leaveBoundary = async <W>(ctrl: BoundaryController<W>, lease: BoundaryLease<W>): Promise<void> => {
  const isLast = releaseSpanLease(ctrl, lease);
  const close = ctrl.close;
  if (!isLast || !close || lease.span.abandoned) return;
  if (lease.span.state === "opening") {
    const span = lease.span;
    span.closeRequested = true;
    const completion = span.opening.then(
      (value) => {
        if (!span.closeRequested) return undefined;
        const teardown = Promise.resolve().then(() => close(value));
        const barrier = teardown.then(() => undefined, () => undefined);
        ctrl.closingBarriers.add(barrier);
        syncClosing(ctrl);
        return teardown.then(
          () => {
            ctrl.closingBarriers.delete(barrier);
            syncClosing(ctrl);
          },
          () => {
            ctrl.closingBarriers.delete(barrier);
            syncClosing(ctrl);
          }
        );
      },
      () => undefined
    );
    await completion;
    return;
  }
  const teardown = lease.span.opening
    .then(
      (value) => ({ ok: true as const, value }),
      () => ({ ok: false as const })
    )
    .then((resolved) => (resolved.ok ? close(resolved.value) : undefined));
  const barrier = teardown.then(
    () => undefined,
    () => undefined
  );
  ctrl.closingBarriers.add(barrier);
  syncClosing(ctrl);
  try {
    await teardown;
  } finally {
    ctrl.closingBarriers.delete(barrier);
    syncClosing(ctrl);
  }
};
