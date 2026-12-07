import { expect, test, type Page } from "@playwright/test";
import path from "node:path";

/**
 * End-to-end: import the synthetic Lemon Lime batch sheet, attach ingredient data, set packaging,
 * and check the reviewed values. Uses synthetic, clearly-labelled test ingredients (no USDA calls).
 */
const zeros = ["total_fat", "saturated_fat", "trans_fat", "cholesterol", "sodium", "total_carbohydrate", "dietary_fiber", "total_sugars", "added_sugars", "protein", "vitamin_d", "calcium", "iron", "potassium"];
const prof = (id: string, name: string, over: Record<string, string> = {}, extra: Record<string, unknown> = {}) => ({
  id, name: `${name} (synthetic)`, source: "custom", addedSugar: "not_added", verification: "user_provided", revision: 1, updatedAt: "2026-01-01",
  nutrients: Object.fromEntries(zeros.map((n) => [n, over[n] !== undefined ? { amount: over[n], per: { value: "100", unit: "g" }, status: "supplier_declared" } : { amount: "0", per: { value: "100", unit: "g" }, status: "explicit_zero" }])),
  ...extra,
});

let accountSeq = 0;
/** Each test gets its own account and therefore its own organization. */
async function signUp(page: Page) {
  const email = `e2e-${Date.now()}-${accountSeq++}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Company or workspace name").fill("E2E Test Beverage Co (synthetic)");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL((u) => u.pathname === "/");
  return email;
}

test("batch sheet to reviewed nutrition values", async ({ page }) => {
  await signUp(page);
  for (const p of [
    prof("water", "Filtered water", {}, { densityGPerMl: "1" }),
    prof("sugar", "Cane sugar", { total_carbohydrate: "100", total_sugars: "100", added_sugars: "100" }, { addedSugar: "added" }),
    prof("citric", "Citric acid"),
    prof("lime", "Natural lime flavor"),
    prof("nacit", "Sodium citrate", { sodium: "30000" }),
  ]) {
    const res = await page.request.post("/api/ingredients", { data: p });
    expect(res.status()).toBe(201);
  }
  await page.reload();

  await page.getByRole("link", { name: "Start a new batch" }).first().click();
  await page.waitForURL(/\/formulations\/[0-9a-f-]{36}$/);
  await page.locator('input[type="file"]').setInputFiles(path.join(__dirname, "../fixtures/batch-sheets/lemon-lime-synthetic.csv"));
  await expect(page.getByText("6 ingredient line(s) ready")).toBeVisible();
  await expect(page.getByText(/could not be fully checked/)).toBeVisible();
  await page.getByRole("button", { name: "Use as ingredient list" }).click();

  // Step 2: product name and yield came from the sheet; match ingredients from the library.
  await expect(page.getByRole("heading", { name: /Lemon Lime Sparkling Water/ })).toBeVisible();
  const rows = page.locator("tbody tr").filter({ has: page.getByLabel("Ingredient name") });
  for (const [i, lib] of [[0, "Filtered water"], [1, "Cane sugar"], [2, "Citric acid"], [4, "Natural lime flavor"], [5, "Sodium citrate"]] as const) {
    await rows.nth(i).getByRole("button", { name: "Match" }).click();
    await page.getByRole("listitem").filter({ hasText: lib }).getByRole("button", { name: "Use" }).click();
  }
  await expect(page.getByText("5/6")).toBeVisible();
  await expect(page.getByText("Final export unavailable")).toBeVisible();

  // Lemon flavor: no data yet, enter it manually as a new ingredient.
  await rows.nth(3).getByRole("button", { name: "Match" }).click();
  await page.getByRole("button", { name: "New ingredient" }).click();
  for (const n of ["Total Fat", "Saturated Fat", "Trans Fat", "Cholesterol", "Sodium", "Total Carbohydrate", "Dietary Fiber", "Total Sugars", "Added Sugars", "Protein", "Vitamin D", "Calcium", "Iron", "Potassium"]) {
    await page.getByLabel(`${n} status`).selectOption("explicit_zero");
  }
  await page.getByRole("button", { name: "Save and use" }).click();
  await expect(page.getByText("6/6")).toBeVisible();

  // Step 3 and 4
  await page.getByRole("button", { name: "Continue to Packaging" }).click();
  await page.getByRole("button", { name: "12 fl oz", exact: true }).click();
  await expect(page.getByText("single-serving container")).toBeVisible();
  await page.getByRole("button", { name: "Continue to Review" }).click();
  const row = (name: string) => page.locator("tr").filter({ has: page.getByRole("cell", { name, exact: true }) });
  await expect(row("Calories").locator("td").nth(2)).toHaveText("35");
  await expect(row("Added Sugars").locator("td").nth(2)).toHaveText("9 g");
  await expect(row("Added Sugars").locator("td").nth(3)).toHaveText("18%");
  await expect(row("Sodium").locator("td").nth(2)).toHaveText("35 mg");
  await expect(page.getByText("Final export unavailable")).toHaveCount(0);

  // Step 5: revision + export
  await page.getByRole("button", { name: "Continue to Export" }).click();
  await expect(page.getByText(/Passed all implemented checks/)).toBeVisible();
  // Label artwork, ingredient statement and allergens
  const preview = page.getByLabel("Nutrition Facts label preview", { exact: true });
  await expect(preview).toContainText("Includes 9g Added Sugars");
  await expect(page.getByText("Final export available")).toBeVisible();
  await expect(page.getByText(/Ingredients: Filtered water \(synthetic\), Cane sugar \(synthetic\)/)).toBeVisible();
  await expect(page.getByText(/allergen status unknown/).first()).toBeVisible();
  const svgDl = page.waitForEvent("download");
  await page.getByRole("button", { name: "SVG", exact: true }).click();
  expect((await svgDl).suggestedFilename()).toBe("Lemon_Lime_Sparkling_Water_SYNTHETIC_TEST_DATA_nutrition_facts.svg");
  const pngDl = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG 300 DPI" }).click();
  expect((await pngDl).suggestedFilename()).toMatch(/_300dpi\.png$/);
  const pdfDl = page.waitForEvent("download");
  await page.getByRole("button", { name: "PDF (vector)" }).click();
  const pdf = await pdfDl;
  expect(pdf.suggestedFilename()).toMatch(/nutrition_facts\.pdf$/);
  const reportDl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download report (HTML)" }).click();
  expect((await reportDl).suggestedFilename()).toMatch(/_calculation_report\.html$/);
  await page.getByRole("button", { name: "Save revision" }).click();
  await expect(page.getByText(/Rev 1/)).toBeVisible();
  await expect(page.getByText("All changes saved")).toBeVisible();
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download nutrition summary (CSV)" }).click();
  expect((await dl).suggestedFilename()).toBe("Lemon_Lime_Sparkling_Water_SYNTHETIC_TEST_DATA_nutrition.csv");

  // Persistence: reload shows the saved working copy and the immutable revision.
  await page.reload();
  await expect(page.getByRole("heading", { name: /Lemon Lime Sparkling Water/ })).toBeVisible();
  await page.getByRole("button", { name: /Export/ }).first().click();
  await expect(page.getByText(/Rev 1/)).toBeVisible();

  // The history arrives without snapshots; restoring fetches that one revision and copies it into the draft.
  const opened = await page.request.get(page.url().replace("/formulations/", "/api/formulations/"));
  expect((await opened.json()).draft.history).toEqual([{ revision: 1, savedAt: expect.any(String), note: "Saved revision" }]);
  await page.getByRole("button", { name: /Import/ }).first().click();
  await page.getByLabel("Product name").fill("Renamed after the revision");
  await expect(page.getByRole("heading", { name: "Renamed after the revision" })).toBeVisible();
  await page.getByRole("button", { name: /Export/ }).first().click();
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("heading", { name: /Lemon Lime Sparkling Water/ })).toBeVisible();
  await expect(page.getByText("All changes saved")).toBeVisible();
});

test("pages require login and data is private to each organization", async ({ page, browser }) => {
  await page.goto("/formulations");
  await expect(page).toHaveURL(/\/login\?next=%2Fformulations/);
  expect((await page.request.get("/api/formulations")).status()).toBe(401);

  await signUp(page);
  await page.goto("/formulations/new");
  await page.waitForURL(/\/formulations\/[0-9a-f-]{36}$/);
  const url = page.url();

  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signUp(otherPage);
  await otherPage.goto(url);
  await expect(otherPage.getByText("This formulation was not found in your workspace.")).toBeVisible();
  const id = url.split("/").pop();
  expect((await otherPage.request.get(`/api/formulations/${id}`)).status()).toBe(404);
  expect((await otherPage.request.delete(`/api/formulations/${id}`)).status()).toBe(404);
  await other.close();
});

test("regulated categories are shown but not selectable", async ({ page }) => {
  await signUp(page);
  await page.goto("/formulations/new");
  await page.waitForURL(/\/formulations\/[0-9a-f-]{36}$/);
  await expect(page.locator("option", { hasText: "Alcoholic beverage (in development)" })).toHaveAttribute("disabled", "");
});

test("PDF batch sheets: unreadable files are explained, readable ones reach the ingredient list", async ({ page }) => {
  await signUp(page);
  await page.goto("/formulations/new");
  await page.waitForURL(/\/formulations\/[0-9a-f-]{36}$/);
  const file = page.locator('input[type="file"]');
  const pdf = (name: string) => path.join(__dirname, "../fixtures/pdf", name);

  // Too large: stopped in the browser, nothing is sent.
  await file.setInputFiles({ name: "big.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(4 * 1024 * 1024 + 1) });
  await expect(page.getByText("File is larger than 4 MB.")).toBeVisible();

  // A scan has no text, and a protected file cannot be opened: each says why and loads nothing.
  await file.setInputFiles(pdf("no-text.pdf"));
  await expect(page.getByText(/no text that can be read/)).toBeVisible();
  await file.setInputFiles(pdf("password-protected.pdf"));
  await expect(page.getByText(/password-protected/)).toBeVisible();
  await expect(page.getByText(/ingredient line\(s\) ready/)).toHaveCount(0);

  // A scan that carries an OCR text layer is read, with a warning about where the text came from.
  await file.setInputFiles(pdf("ocr-layer.pdf"));
  await expect(page.getByText(/OCR layer over a scan/)).toBeVisible();
  await expect(page.getByText("6 ingredient line(s) ready")).toBeVisible();

  // A table that runs over two pages is offered joined, with each page still selectable.
  await file.setInputFiles(pdf("two-pages.pdf"));
  await expect(page.getByText("58 ingredient line(s) ready")).toBeVisible();
  await expect(page.getByText(/OCR layer over a scan/)).toHaveCount(0);
  const pages = page.locator("label").filter({ hasText: /^Page/ }).locator("select");
  await expect(pages.locator("option")).toHaveText(["All pages", "Page 1", "Page 2"]);
  await pages.selectOption({ label: "Page 2" });
  await expect(page.getByText("27 ingredient line(s) ready")).toBeVisible();

  // A formatted spreadsheet saved as PDF: every column is recognised, and the lines carry over.
  await file.setInputFiles(pdf("styled-spreadsheet.pdf"));
  await expect(page.getByText("6 ingredient line(s) ready")).toBeVisible();
  await expect(page.getByText(/read from a PDF/)).toBeVisible();
  for (const [i, role] of ["sku", "ingredient", "quantity", "unit", "percent", "notes"].entries()) {
    await expect(page.getByLabel(`Column ${i + 1} role`)).toHaveValue(role);
  }
  await page.getByRole("button", { name: "Use as ingredient list" }).click();
  await expect(page.getByRole("heading", { name: /Test Lemon Lime Soda/ })).toBeVisible();
  const names = page.locator("tbody tr").getByLabel("Ingredient name");
  await expect(names).toHaveCount(6);
  await expect(names.first()).toHaveValue("Filtered water");
  await expect(names.nth(4)).toHaveValue("Natural lemon lime flavor");
});
