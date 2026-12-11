import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/fixtures/negative/*.spec.ts"],
  },
});
