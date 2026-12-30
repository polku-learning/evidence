import { mintRuntimeBoundary } from "../../../src/harness.js";

export const boundary = mintRuntimeBoundary({
  kind: "\t\n",
  open: () => ({ ok: 1 }),
});
