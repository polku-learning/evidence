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
export const acquireBoundary = (ctrl) => {
    if (!ctrl.opening) {
        const closing = ctrl.closing;
        ctrl.opening = (closing ?? Promise.resolve()).then(() => ctrl.open());
    }
    return ctrl.opening;
};
export const enterBoundary = async (ctrl) => {
    ctrl.activeCount += 1;
    try {
        return await acquireBoundary(ctrl);
    }
    catch (err) {
        if (ctrl.activeCount > 0)
            ctrl.activeCount -= 1;
        if (ctrl.activeCount === 0)
            ctrl.opening = undefined;
        throw err;
    }
};
export const leaveBoundary = async (ctrl) => {
    if (ctrl.activeCount > 0)
        ctrl.activeCount -= 1;
    if (ctrl.activeCount !== 0)
        return;
    const opening = ctrl.opening;
    ctrl.opening = undefined;
    const close = ctrl.close;
    if (!opening || !close)
        return;
    const teardown = opening
        .then((value) => ({ ok: true, value }), () => ({ ok: false }))
        .then((resolved) => (resolved.ok ? close(resolved.value) : undefined));
    const barrier = teardown.then(() => undefined, () => undefined);
    ctrl.closing = barrier;
    try {
        await teardown;
    }
    finally {
        if (ctrl.closing === barrier)
            ctrl.closing = undefined;
    }
};
