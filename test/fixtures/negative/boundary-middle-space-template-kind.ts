import { mintRuntimeBoundary } from "../../../src/harness.js";

declare const kind: `${string} ${string}`;

mintRuntimeBoundary({
  kind,
  open: () => ({ ok: 1 }),
});
