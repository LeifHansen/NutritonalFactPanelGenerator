import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

let seq = 0;
async function signUpWithSample(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(`design-${Date.now()}-${seq++}@example.test`);
  await page.getByLabel("Password").fill("design-password-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  await page.getByRole("button", { name: "Try the sample project" }).first().click();
  await page.waitForURL(/\/formulations\/[0-9a-f-]{36}$/);
  await expect(page.getByText("All changes saved")).toBeVisible();
  return page.url();
}

async function expectNoSeriousA11yIssues(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
}

test("dashboard hero, workflow tiles and sample project", async ({ page }) => {
  const url = await signUpWithSample(page);
  await expect(page.getByText("Sample project · fictional data")).toBeVisible();
  await expect(page.getByLabel("Live Nutrition Facts label preview")).toContainText("SAMPLE DATA");

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good things are brewing." })).toBeVisible();
  await expect(page).toHaveTitle("Nutritional Fact Panel Generator");
  await expect(page.getByRole("banner").getByRole("link", { name: "Nutritional Fact Panel Generator" })).toBeVisible();
  const tiles = page.getByRole("navigation", { name: "Workflow" }).getByRole("link");
  await expect(tiles).toHaveText([/Formulate/, /Validate/, /Export/]);
  // Planned beverage types are shown as information only: nothing in that card can be clicked.
  const planned = page.locator("section").filter({ has: page.getByRole("heading", { name: "More beverage types" }) });
  await expect(planned.getByRole("listitem")).toHaveText([/Alcoholic beverages.*Not available yet/, /Hemp and cannabis beverages.*Not available yet/]);
  await expect(planned.locator("a, button, input, select")).toHaveCount(0);
  await expectNoSeriousA11yIssues(page);

  // Validate tile leads to a project list whose links open the Review stage.
  await tiles.nth(1).click();
  await expect(page.getByRole("heading", { name: "Choose a project to validate" })).toBeVisible();
  await page.getByRole("link", { name: /Orchard Fizz/ }).click();
  await expect(page).toHaveURL(`${url}?step=review`);
  await expect(page.getByRole("button", { name: /Review/ }).and(page.locator('[aria-current="step"]'))).toBeVisible();
});

test("sign-in pages carry the brand, say what the app does and pass accessibility checks", async ({ page }) => {
  for (const [path, title] of [["/login", "Log in"], ["/signup", "Create account"]] as const) {
    await page.goto(path);
    await expect(page).toHaveTitle(`${title} · Nutritional Fact Panel Generator`);
    await expect(page.getByRole("banner").getByRole("link", { name: "Nutritional Fact Panel Generator" })).toBeVisible();
    const panel = page.getByRole("complementary", { name: "What this app does" });
    await expect(panel.getByRole("listitem")).toHaveText([/Batch input/, /Ingredient analysis/, /Auto calculation/, /Nutrition Facts panel/, /Export/]);
    await expect(panel).toContainText("not FDA-approved or guaranteed compliant");
    await expectNoSeriousA11yIssues(page);
  }
  // The brand files are served without a session.
  for (const file of ["/brand/mark.svg", "/brand/art/hero-beverages.webp", "/icon.svg", "/favicon.ico", "/apple-icon.png"]) {
    expect((await page.request.get(file)).status(), file).toBe(200);
  }
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});

test("workspace stages pass automated accessibility checks", async ({ page }) => {
  const url = await signUpWithSample(page);
  // Each stage is checked once its own content is on screen (the import and export stages load on demand).
  const stages = { import: "Import a batch sheet", ingredients: "Ingredients", packaging: "Packaging", review: "Nutrition results", export: "Revision history" };
  for (const [step, heading] of Object.entries(stages)) {
    await page.goto(`${url}?step=${step}`);
    await expect(page.getByText("All changes saved")).toBeVisible();
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
    await expectNoSeriousA11yIssues(page);
  }
  await page.goto("/ingredients");
  await expectNoSeriousA11yIssues(page);
});

test("keyboard: skip link, stage navigation moves focus", async ({ page }) => {
  const url = await signUpWithSample(page);
  await page.goto(url);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /Packaging/ }).first().focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Stage 3 of 5: Packaging" })).toBeFocused();
});

test("mobile: editor and label preview toggle, no page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await signUpWithSample(page);
  await expect(page.getByLabel("Live Nutrition Facts label preview")).toBeHidden();
  await page.getByRole("button", { name: "Label preview" }).click();
  await expect(page.getByLabel("Live Nutrition Facts label preview")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});

test("print hides app chrome", async ({ page }) => {
  const url = await signUpWithSample(page);
  await page.goto(`${url}?step=export`);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Workflow stages" })).toBeHidden();
  await expect(page.getByLabel("Nutrition Facts label preview", { exact: true })).toBeVisible();
});
