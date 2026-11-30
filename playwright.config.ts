import { defineConfig } from "@playwright/test";

/** E2E runs against a real PostgreSQL database (E2E_DATABASE_URL); migrations run in global setup. */
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/bls_e2e";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: "http://localhost:3100", trace: "off" },
  webServer: { command: "npx next start -p 3100", url: "http://localhost:3100/login", reuseExistingServer: true, timeout: 120_000, env: { DATABASE_URL } },
});
