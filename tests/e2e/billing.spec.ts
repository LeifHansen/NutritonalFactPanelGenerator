import { expect, test } from "@playwright/test";
import postgres from "postgres";

const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/bls_e2e";

// Its own client address, so this sign-up does not count against the other tests' sign-up limit.
test.use({ extraHTTPHeaders: { "x-forwarded-for": "203.0.113.77" } });

test("the free trial is shown, and once it ends only the billing page works", async ({ page }) => {
  const email = `e2e-billing-${Date.now()}@example.test`;
  await page.goto("/signup");
  await expect(page.getByText("Free for 14 days, no card needed. Then $10 per month.")).toBeVisible();
  await page.getByLabel("Company or workspace name").fill("E2E Billing Co (synthetic)");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByRole("link", { name: "Free trial: 14 days left" })).toBeVisible();

  await page.goto("/billing");
  await expect(page.getByText("Free trial · 14 days left")).toBeVisible();
  await expect(page.getByRole("button", { name: "Subscribe for $10 per month" })).toBeVisible();
  await page.screenshot({ path: "test-results/billing-trial.png", fullPage: true });

  const sql = postgres(DATABASE_URL, { max: 1 });
  try {
    await sql`update organizations set trial_ends_at = now() - interval '1 minute'
      where id = (select organization_id from organization_members m join users u on u.id = m.user_id where u.email = ${email})`;
  } finally {
    await sql.end();
  }

  expect((await page.request.get("/api/formulations")).status()).toBe(402);
  await page.goto("/");
  await page.waitForURL((u) => u.pathname === "/billing");
  await expect(page.getByText("Your free trial has ended.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Subscribe for $10 per month" })).toBeVisible();
  await page.screenshot({ path: "test-results/billing-ended.png", fullPage: true });
  expect((await page.request.get("/api/auth/me")).status()).toBe(200);
});
