import { expect, test } from "@playwright/test";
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

test("batch sheet to reviewed nutrition values", async ({ page }) => {
  await page.goto("/");
  await page.evaluate((lib) => localStorage.setItem("bls.ingredients.v1", JSON.stringify(Object.fromEntries(lib.map((p) => [p.id, p])))), [
    prof("water", "Filtered water", {}, { densityGPerMl: "1" }),
    prof("sugar", "Cane sugar", { total_carbohydrate: "100", total_sugars: "100", added_sugars: "100" }, { addedSugar: "added" }),
    prof("citric", "Citric acid"),
    prof("lime", "Natural lime flavor"),
    prof("nacit", "Sodium citrate", { sodium: "30000" }),
  ]);

  await page.getByRole("link", { name: "Create new beverage" }).click();
  await page.waitForURL(/\/formulations\/[\w-]+$/);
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
  const preview = page.getByLabel("Nutrition Facts label preview");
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
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download nutrition summary (CSV)" }).click();
  expect((await dl).suggestedFilename()).toBe("Lemon_Lime_Sparkling_Water_SYNTHETIC_TEST_DATA_nutrition.csv");
});

test("regulated categories are shown but not selectable", async ({ page }) => {
  await page.goto("/formulations/new");
  await page.waitForURL(/\/formulations\/[\w-]+$/);
  await expect(page.locator("option", { hasText: "Alcoholic beverage (in development)" })).toHaveAttribute("disabled", "");
});
