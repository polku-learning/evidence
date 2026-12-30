import { mintRuntimeBoundary } from "../../../src/harness.js";

export const boundary = mintRuntimeBoundary({
  kind: "   ",
  open: () => ({ ok: 1 }),
});
