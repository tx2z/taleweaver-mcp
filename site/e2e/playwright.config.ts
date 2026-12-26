import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

// The Makefile passes the preview port and the command that serves dist/browser.
const port = process.env["PREVIEW_PORT"];
const command = process.env["PREVIEW_CMD"];
if (!port || !command) {
  throw new Error("PREVIEW_PORT and PREVIEW_CMD are not set: run the tests through make e2e");
}
const viewports = [
  { width: 390, height: 844 },
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
  { width: 1440, height: 900 },
];

export default defineConfig({
  testDir: ".",
  workers: 2,
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    command,
    cwd: resolve(import.meta.dirname, ".."),
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 10_000 },
    timeout: 60_000,
  },
  projects: (["chromium", "webkit"] as const).flatMap((browserName) =>
    viewports.map((viewport) => ({
      name: `${browserName}-${String(viewport.width)}x${String(viewport.height)}`,
      use: { browserName, viewport },
    })),
  ),
});
