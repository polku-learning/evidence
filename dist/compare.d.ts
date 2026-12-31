export declare class SyncOnlyError extends TypeError {
}
export declare const isPromiseLike: (v: unknown) => v is PromiseLike<unknown>;
export declare const suppressRejection: (value: PromiseLike<unknown>) => void;
export declare const assertSyncWantValue: (v: unknown) => unknown;
export declare const assertValidEvidence: (v: unknown, phase: "run" | "want") => void;
export declare const stableKey: (v: unknown) => string;
export declare const assertEvidenceEqual: (actual: unknown, expected: unknown, input?: unknown) => void;
export declare const deepClone: <T>(value: T) => T;
export declare const sameFiniteInput: (a: unknown, b: unknown) => boolean;
export declare const prepareCase: <X>(input: X, want: (value: X) => unknown, source: "cases" | "arb") => {
    sample: X;
    check: (actual: unknown) => void;
};
