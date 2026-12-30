import { mintRuntimeBoundary } from "../../../src/harness.js";

declare const kind: "ok" | "";

export const boundary = mintRuntimeBoundary({
  kind,
  open: () => ({ ok: 1 }),
});
