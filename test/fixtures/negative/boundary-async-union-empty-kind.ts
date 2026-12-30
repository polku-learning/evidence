import { mintRuntimeBoundary } from "../../../src/harness.js";

export const boundary = mintRuntimeBoundary({
  kind: "",
  open: () =>
    Math.random() < 0
      ? { mode: "sync" as const }
      : Promise.resolve({ mode: "async" as const }),
});
