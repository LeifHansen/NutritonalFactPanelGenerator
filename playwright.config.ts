import { defineConfig } from "@playwright/test";

/** E2E runs against a real PostgreSQL database (E2E_DATABASE_URL); migrations run in global setup. */
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/bls_e2e";
/**
 * AI reading of PDFs is pointed at a stand-in for Google's API that the test itself starts on this
 * port, with a key that is not a real one. No test calls Google.
 */
export const FAKE_GEMINI_PORT = 3199;
const GEMINI = { GEMINI_API_KEY: "e2e-not-a-real-key", GEMINI_API_BASE_URL: `http://127.0.0.1:${FAKE_GEMINI_PORT}/v1`, GEMINI_MODEL: "" };

/**
 * Billing is switched on with a key Stripe would reject. Tests never reach Stripe: they stay in the
 * free trial or end it in the database, and never press Subscribe.
 */
const STRIPE = { STRIPE_SECRET_KEY: "sk_test_e2e_not_a_real_key" };

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: "http://localhost:3100", trace: "off" },
  webServer: { command: "npx next start -p 3100", url: "http://localhost:3100/login", reuseExistingServer: true, timeout: 120_000, env: { DATABASE_URL, ...GEMINI, ...STRIPE } },
});
