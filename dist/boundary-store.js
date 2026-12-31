const CONTROLLERS = new WeakMap();
const syncClosing = (ctrl) => {
    if (ctrl.closingBarriers.size === 0) {
        ctrl.closing = undefined;
        return;
    }
    ctrl.closing = Promise.all([...ctrl.closingBarriers]).then(() => undefined);
};
export const registerBoundary = (token, ctrl) => {
    CONTROLLERS.set(token, ctrl);
};
export const getController = (boundary, name) => {
    const ctrl = typeof boundary === "object" && boundary !== null ? CONTROLLERS.get(boundary) : undefined;
    if (!ctrl)
        throw new TypeError(`scenario "${name}" requires a RuntimeBoundary from mintRuntimeBoundary()`);
    return ctrl;
};
const ensureSpan = (ctrl) => {
    if (!ctrl.span) {
        const hasInitialClosing = ctrl.closing !== undefined;
        const abortController = new AbortController();
        let spanRef;
        const opening = (async () => {
            if (hasInitialClosing) {
                while (ctrl.closing !== undefined) {
                    await ctrl.closing;
                    if (spanRef && (spanRef.abandoned || spanRef.state !== "queued")) {
                        return undefined;
                    }
                }
                if (spanRef)
                    spanRef.state = "opening";
            }
            else {
                await Promise.resolve();
                if (spanRef?.abandoned)
                    return undefined;
                while (ctrl.closing !== undefined) {
                    await ctrl.closing;
                    if (spanRef?.abandoned)
                        return undefined;
                }
            }
            try {
                const value = await ctrl.open(abortController.signal);
                if (spanRef)
                    spanRef.state = "resolved";
                return value;
            }
            catch (err) {
                if (spanRef)
                    spanRef.state = "rejected";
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
const releaseSpanLease = (ctrl, lease) => {
    if (lease.released)
        return false;
    lease.released = true;
    if (!lease.abortController.signal.aborted) {
        lease.abortController.abort(new Error("RuntimeBoundary closed"));
    }
    const { span } = lease;
    if (span.activeCount > 0)
        span.activeCount -= 1;
    if (span.activeCount === 0) {
        if (span.state === "queued")
            span.abandoned = true;
        if (ctrl.span === span) {
            ctrl.span = undefined;
        }
        if (!span.abortController.signal.aborted) {
            span.abortController.abort(new Error("RuntimeBoundary closed"));
        }
    }
    return span.activeCount === 0;
};
export const acquireBoundary = (ctrl) => ensureSpan(ctrl).opening;
export const enterBoundary = (ctrl) => {
    const span = ensureSpan(ctrl);
    span.activeCount += 1;
    const abortController = new AbortController();
    const signal = AbortSignal.any([abortController.signal, span.abortController.signal]);
    const lease = {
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
export const leaveBoundary = async (ctrl, lease) => {
    const isLast = releaseSpanLease(ctrl, lease);
    const close = ctrl.close;
    if (!isLast || !close || lease.span.abandoned)
        return;
    if (lease.span.state === "opening") {
        const span = lease.span;
        span.closeRequested = true;
        const completion = span.opening.then((value) => {
            if (!span.closeRequested)
                return undefined;
            const teardown = Promise.resolve().then(() => close(value));
            const barrier = teardown.then(() => undefined, () => undefined);
            ctrl.closingBarriers.add(barrier);
            syncClosing(ctrl);
            return teardown.then(() => {
                ctrl.closingBarriers.delete(barrier);
                syncClosing(ctrl);
            }, () => {
                ctrl.closingBarriers.delete(barrier);
                syncClosing(ctrl);
            });
        }, () => undefined);
        await completion;
        return;
    }
    const teardown = lease.span.opening
        .then((value) => ({ ok: true, value }), () => ({ ok: false }))
        .then((resolved) => (resolved.ok ? close(resolved.value) : undefined));
    const barrier = teardown.then(() => undefined, () => undefined);
    ctrl.closingBarriers.add(barrier);
    syncClosing(ctrl);
    try {
        await teardown;
    }
    finally {
        ctrl.closingBarriers.delete(barrier);
        syncClosing(ctrl);
    }
};
