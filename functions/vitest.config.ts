import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.{test,spec}.ts", "test/**/*.{test,spec}.ts"],
    environment: "node",
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 20_000,
    setupFiles: ["test/setup.ts"],
    env: { FUNCTIONS_EMULATOR: "true", GCLOUD_PROJECT: "demo-taleweaver-api" },
  },
});
