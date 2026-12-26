const CONTROLLERS = new WeakMap();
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
        ctrl.span = {
            activeCount: 0,
            opening: Promise.resolve().then(() => ctrl.open()),
        };
    }
    return ctrl.span;
};
const releaseSpanLease = (ctrl, lease) => {
    if (lease.released)
        return false;
    lease.released = true;
    const { span } = lease;
    if (span.activeCount > 0)
        span.activeCount -= 1;
    if (span.activeCount === 0 && ctrl.span === span) {
        ctrl.span = undefined;
    }
    return span.activeCount === 0;
};
export const acquireBoundary = (ctrl) => ensureSpan(ctrl).opening;
export const enterBoundary = (ctrl) => {
    const span = ensureSpan(ctrl);
    span.activeCount += 1;
    const lease = {
        ready: span.opening.catch((err) => {
            releaseSpanLease(ctrl, lease);
            throw err;
        }),
        released: false,
        span,
    };
    return lease;
};
export const leaveBoundary = async (ctrl, lease) => {
    const isLast = releaseSpanLease(ctrl, lease);
    if (!isLast || !ctrl.close)
        return;
    const resolved = await lease.span.opening.then((value) => ({ ok: true, value }), () => ({ ok: false }));
    if (resolved.ok)
        await ctrl.close(resolved.value);
};
