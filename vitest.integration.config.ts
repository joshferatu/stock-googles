import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Database-backed auth tests. They run real SQL against a scratch Postgres
 * (`DATABASE_URL_TEST`) and are deliberately separate from `npm test`, which
 * must stay network- and database-free.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
