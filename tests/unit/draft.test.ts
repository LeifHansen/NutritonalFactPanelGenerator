import { describe, expect, it } from "vitest";
import { computeDraft, emptyDraft, FormulationDraft, IngredientProfile, resolveAddedSugars, snapshotRevision, duplicateDraft } from "@/lib/formulation/draft";
import type { NutrientValueInput } from "@/lib/calculations/engine";

// SYNTHETIC profiles for tests only.
const per100 = (amount: string | null, status: NutrientValueInput["status"] = "supplier_declared"): NutrientValueInput => ({ amount, per: { value: 100, unit: "g" }, status });
const zeros = () => Object.fromEntries(["total_fat", "saturated_fat", "trans_fat", "cholesterol", "sodium", "total_carbohydrate", "dietary_fiber", "total_sugars", "protein", "vitamin_d", "calcium", "iron", "potassium"].map((n) => [n, per100("0", "explicit_zero")]));
const profile = (over: Partial<IngredientProfile>): IngredientProfile => ({ id: "p", name: "x", source: "custom", addedSugar: "not_added", verification: "user_provided", nutrients: zeros(), revision: 1, updatedAt: "", ...over });

const sugar = profile({ id: "sugar", name: "Cane sugar (synthetic)", addedSugar: "added", nutrients: { ...zeros(), total_carbohydrate: per100("100"), total_sugars: per100("100") } });
const water = profile({ id: "water", name: "Water (synthetic)", densityGPerMl: "1" });

function draft(): FormulationDraft {
  const d = emptyDraft();
  d.productName = "Test";
  d.finishedYield = { kind: "volume", value: "1000", unit: "L", finishedDensityGPerMl: "" };
  d.lines = [
    { lineId: "w", name: "Water", quantity: "950", unit: "L", profile: water },
    { lineId: "s", name: "Sugar", quantity: "25", unit: "kg", profile: sugar },
  ];
  return d;
}

describe("formulation draft", () => {
  it("classifies sugars as added only when the user says so", () => {
    expect(resolveAddedSugars(sugar)).toMatchObject({ amount: "100" });
    expect(resolveAddedSugars({ ...sugar, addedSugar: "not_added" })).toMatchObject({ amount: "0", status: "explicit_zero" });
    expect(resolveAddedSugars({ ...sugar, addedSugar: "unknown" })).toMatchObject({ amount: null, status: "unknown" });
  });

  it("computes a complete panel and coverage", () => {
    const c = computeDraft(draft());
    expect(c.coverage).toEqual({ complete: 2, total: 2 });
    expect(c.facts?.rows.find((r) => r.nutrientId === "added_sugars")?.declared?.display).toBe("9");
    expect(c.facts?.finalExportAllowed).toBe(true);
    expect(c.formulaPercent.s).not.toBeNull();
  });

  it("blocks unmatched lines, unconfirmed USDA matches, missing units and quantities", () => {
    const d = draft();
    d.lines.push({ lineId: "u", name: "Flavor", quantity: "1", unit: "kg" });
    d.lines.push({ lineId: "q", name: "Acid", quantity: "", unit: "kg", profile: water });
    d.lines.push({ lineId: "n", name: "Salt", quantity: "1", unit: "" , profile: water });
    d.lines[1] = { ...d.lines[1], profile: { ...sugar, verification: "suggested_match" } };
    const codes = computeDraft(d).findings.filter((f) => f.severity === "blocking").map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["INGREDIENT_UNMATCHED", "MATCH_UNCONFIRMED", "LINE_QUANTITY_INVALID", "LINE_UNIT_MISSING", "NUTRIENT_DATA_MISSING"]));
  });

  it("warns when sugars are not classified", () => {
    const d = draft();
    d.lines[1] = { ...d.lines[1], profile: { ...sugar, addedSugar: "unknown" } };
    const c = computeDraft(d);
    expect(c.findings.some((f) => f.code === "ADDED_SUGAR_UNCLASSIFIED")).toBe(true);
    expect(c.facts?.finalExportAllowed).toBe(false);
  });

  it("snapshots revisions and duplicates without sharing history", () => {
    const d = snapshotRevision(draft(), "first");
    expect(d.history[0]).toMatchObject({ revision: 1, note: "first" });
    const copy = duplicateDraft(d);
    expect(copy.id).not.toBe(d.id);
    expect(copy.history).toEqual([]);
    expect(copy.productName).toBe("Test (copy)");
  });
});
