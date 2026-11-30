import { describe, expect, it } from "vitest";
import { generateIngredientStatement } from "@/lib/labeling/ingredientStatement";
import { evaluateAllergens } from "@/lib/labeling/allergens";

describe("ingredient statement (21 CFR 101.4)", () => {
  const lines = [
    { lineId: "1", name: "Cane sugar", massG: "25000", declarationName: "Cane Sugar" },
    { lineId: "2", name: "Filtered water", massG: "950000", declarationName: "Carbonated Water" },
    { lineId: "3", name: "Citric acid", massG: "1250", declarationName: "Citric Acid" },
    { lineId: "4", name: "Lemon flavor", massG: "750", declarationName: "Natural Flavor", role: "flavor" as const },
    { lineId: "5", name: "Lime flavor", massG: "500", declarationName: "Natural Flavor", role: "flavor" as const },
    { lineId: "6", name: "Sodium benzoate", massG: "200", declarationName: "Sodium Benzoate", role: "preservative" as const, preservativeFunction: "preservative" },
  ];
  it("orders by predominance and merges identical declarations", () => {
    const r = generateIngredientStatement(lines);
    expect(r.text).toBe("Ingredients: Carbonated Water, Cane Sugar, Citric Acid, Natural Flavor, Sodium Benzoate (preservative).");
    expect(r.items.find((i) => i.name === "Natural Flavor")?.massG).toBe("1250");
    expect(r.findings).toEqual([]);
  });
  it("applies the 2% rule only when asked", () => {
    expect(generateIngredientStatement(lines, { twoPercentRule: true }).text).toBe("Ingredients: Carbonated Water, Cane Sugar, Contains 2% or less of Citric Acid, Natural Flavor, Sodium Benzoate (preservative).");
  });
  it("blocks unknown weights, unexplained preservatives and unjustified processing aids", () => {
    const r = generateIngredientStatement([
      { lineId: "a", name: "Water", massG: null },
      { lineId: "b", name: "Potassium sorbate", massG: "10", role: "preservative" },
      { lineId: "c", name: "Silicone antifoam", massG: "1", role: "processing_aid" },
    ]);
    expect(r.text).toBeNull();
    expect(r.findings.map((f) => f.code).sort()).toEqual(["PRESERVATIVE_FUNCTION_MISSING", "PROCESSING_AID_UNJUSTIFIED", "STATEMENT_MASS_UNKNOWN"]);
  });
  it("excludes justified processing aids and lists them", () => {
    const r = generateIngredientStatement([{ lineId: "a", name: "Water", massG: "100" }, { lineId: "c", name: "Antifoam", massG: "1", role: "processing_aid", processingAidJustification: "Removed during processing (supplier letter 2026-03)" }]);
    expect(r.text).toBe("Ingredients: Water.");
    expect(r.excluded[0].name).toBe("Antifoam");
  });
  it("renders sub-ingredients in parentheses", () => {
    expect(generateIngredientStatement([{ lineId: "a", name: "Flavor blend", massG: "5", declarationName: "Natural Flavor", subIngredients: "contains gum arabic" }]).text).toBe("Ingredients: Natural Flavor (contains gum arabic).");
  });
});

describe("allergens", () => {
  it("builds a Contains statement with specific tree nut and fish names", () => {
    const r = evaluateAllergens([
      { lineId: "1", name: "Milk powder", allergens: { milk: { status: "contains" }, ...free("eggs", "fish", "crustacean_shellfish", "tree_nuts", "peanuts", "wheat", "soybeans", "sesame") } },
      { lineId: "2", name: "Almond paste", allergens: { tree_nuts: { status: "contains", specific: "almond" }, ...free("milk", "eggs", "fish", "crustacean_shellfish", "peanuts", "wheat", "soybeans", "sesame") } },
    ]);
    expect(r.statement).toBe("Contains: Milk, Almond.");
    expect(r.findings).toEqual([]);
  });
  it("keeps unknown status visible and never assumes free-from", () => {
    const r = evaluateAllergens([{ lineId: "1", name: "Lemon flavor" }]);
    expect(r.statement).toBeNull();
    expect(r.unknown[0].allergens).toHaveLength(9);
    expect(r.findings[0]).toMatchObject({ code: "ALLERGEN_STATUS_UNKNOWN", severity: "warning" });
  });
  it("blocks when the tree nut type is missing", () => {
    const r = evaluateAllergens([{ lineId: "1", name: "Nut mix", allergens: { tree_nuts: { status: "contains" } } }]);
    expect(r.findings.some((f) => f.code === "ALLERGEN_SPECIFIC_MISSING" && f.severity === "blocking")).toBe(true);
  });
});

function free(...ids: string[]) {
  return Object.fromEntries(ids.map((i) => [i, { status: "free_from" as const }]));
}
