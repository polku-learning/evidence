export const validateHeader = (spec, name, kind) => {
    if (!Array.isArray(spec) || spec.length === 0)
        throw new TypeError(`${kind}() requires a non-empty spec array`);
    const ids = spec.map((id) => {
        if (typeof id !== "string" || id.trim().length === 0)
            throw new TypeError(`${kind}() spec entries must be non-empty strings`);
        return id.trim();
    });
    if (typeof name !== "string" || name.trim().length === 0)
        throw new TypeError(`${kind}() requires a non-empty name`);
    return `[${ids.join(", ")}] ${name.trim()}`;
};
