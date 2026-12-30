import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/fixtures/boundary-teardown/*.spec.ts"],
  },
});
