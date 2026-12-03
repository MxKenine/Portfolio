import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    env: {
      JWT_SECRET: "secret-de-test",
    },
    // Les tests SQL partagent une base : on évite de les lancer en parallèle
    fileParallelism: false,
    coverage: {
      include: ["services/**", "repositories/**", "middleware/**", "errors/**", "routes/**"],
      exclude: ["middleware/upload.js", "middleware/sendConfirmationEmail.js"],
    },
  },
});
