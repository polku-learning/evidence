export const validateHeader = (spec, name, kind) => {
    if (!Array.isArray(spec) || spec.length === 0)
        throw new TypeError(`${kind}() requires a non-empty spec array`);
    const ids = [];
    for (let i = 0; i < spec.length; i += 1) {
        const id = spec[i];
        if (typeof id !== "string" || id.trim().length === 0)
            throw new TypeError(`${kind}() spec entries must be non-empty strings`);
        ids.push(id.trim());
    }
    if (typeof name !== "string" || name.trim().length === 0)
        throw new TypeError(`${kind}() requires a non-empty name`);
    return `[${ids.join(", ")}] ${name.trim()}`;
};
