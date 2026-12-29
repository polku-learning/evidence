import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/fixtures/filtered-boundary/*.spec.ts"],
  },
});
