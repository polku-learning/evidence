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
export const getBoundarySignal = (ctrl) => {
    ctrl.abortController ??= new AbortController();
    return ctrl.abortController.signal;
};
export const acquireBoundary = (ctrl) => {
    ctrl.abortController ??= new AbortController();
    ctrl.opening ??= Promise.resolve().then(() => ctrl.open());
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
        if (ctrl.activeCount === 0) {
            ctrl.opening = undefined;
            ctrl.abortController = undefined;
        }
        throw err;
    }
};
export const leaveBoundary = async (ctrl) => {
    if (ctrl.activeCount > 0)
        ctrl.activeCount -= 1;
    if (ctrl.activeCount !== 0)
        return;
    const abortController = ctrl.abortController;
    const opening = ctrl.opening;
    ctrl.abortController = undefined;
    ctrl.opening = undefined;
    abortController?.abort(new Error("Runtime boundary closed"));
    if (!opening || !ctrl.close)
        return;
    const resolved = await opening.then((value) => ({ ok: true, value }), () => ({ ok: false }));
    if (resolved.ok)
        await ctrl.close(resolved.value);
};
