import { describe, expect, it } from "vitest";
import { calculateFormulation, amountInPortion } from "@/lib/calculations/engine";
import { buildNutritionFacts } from "@/lib/regulatory/fda/nutritionFacts";
import { lemonLimeIngredients } from "../fixtures/lemonLime";
import { NutrientId } from "@/lib/nutrition/nutrients";
import { FDA_MANDATORY_ORDER } from "@/lib/regulatory/fda/nutritionFacts";

const IDS = FDA_MANDATORY_ORDER.filter((n) => n !== "energy") as NutrientId[];
const yieldL = { kind: "volume" as const, value: 1000, unit: "L" as const };

describe("calculation engine — synthetic Lemon Lime fixture", () => {
  it("never zero-fills missing data", () => {
    const r = calculateFormulation({ ingredients: lemonLimeIngredients(false), finishedYield: yieldL }, IDS);
    expect(r.nutrients.sodium.batchTotal).toBeNull();
    expect(r.nutrients.sodium.complete).toBe(false);
    expect(r.nutrients.sodium.missingLineIds).toEqual(["lemon"]);
    expect(r.findings.some((f) => f.code === "NUTRIENT_DATA_MISSING" && f.severity === "blocking")).toBe(true);
    const nf = buildNutritionFacts({ calculation: r, category: "sparkling", container: { value: "12", unit: "fl_oz_us", word: "can" }, energyMethod: "GENERAL_FACTORS_4_4_9" });
    expect(nf.finalExportAllowed).toBe(false);
  });

  it("uses finished yield, not the sum of ingredient volumes", () => {
    const r = calculateFormulation({ ingredients: lemonLimeIngredients(true), finishedYield: yieldL }, IDS);
    // 25,000 g sugar / 1,000,000 mL × 354.8823547500 mL (12 US fl oz)
    expect(amountInPortion(r, "added_sugars", { value: 12, unit: "fl_oz_us" })!.toString()).toBe("8.87205886875");
    // 350 g × 30% = 105,000 mg sodium / 1,000,000 mL × 354.88 mL
    expect(amountInPortion(r, "sodium", { value: 12, unit: "fl_oz_us" })!.toFixed(4)).toBe("37.2626");
  });

  it("produces a complete Nutrition Facts result when data is complete", () => {
    const r = calculateFormulation({ ingredients: lemonLimeIngredients(true), finishedYield: yieldL }, IDS);
    const nf = buildNutritionFacts({ calculation: r, category: "sparkling", container: { value: "12", unit: "fl_oz_us", word: "can" }, energyMethod: "GENERAL_FACTORS_4_4_9" });
    const row = (id: NutrientId) => nf.rows.find((x) => x.nutrientId === id)!;
    expect(nf.servingSizeText).toBe("1 can (355 mL)");
    expect(nf.servingsPerContainerText).toBe("1");
    // 8.872 g carb × 4 = 35.49 kcal → nearest 5 = 35
    expect(row("energy").declared!.display).toBe("35");
    expect(row("added_sugars").declared!.display).toBe("9");
    expect(row("added_sugars").percentDv!.declared.toString()).toBe("18");
    expect(row("sodium").declared!.display).toBe("35");
    expect(row("sodium").percentDv!.declared.toString()).toBe("2");
    expect(row("total_fat").declared!.display).toBe("0");
    expect(nf.findings.filter((f) => f.severity === "blocking")).toEqual([]);
    // Vitamin/mineral rounding is flagged for verification, so warnings remain.
    expect(nf.findings.some((f) => f.code === "RULE_NEEDS_VERIFICATION")).toBe(true);
    expect(nf.finalExportAllowed).toBe(true);
  });

  it("blocks unresolved volume quantities without density", () => {
    const ings = lemonLimeIngredients(true);
    delete ings[0].densityGPerMl;
    const r = calculateFormulation({ ingredients: ings, finishedYield: yieldL }, IDS);
    expect(r.findings.find((f) => f.code === "INGREDIENT_MASS_UNRESOLVED")?.lineId).toBe("water");
    expect(r.nutrients.sodium.batchTotal).toBeNull();
  });

  it("requires a valid finished yield", () => {
    const r = calculateFormulation({ ingredients: lemonLimeIngredients(true), finishedYield: { kind: "volume", value: 0, unit: "L" } }, IDS);
    expect(r.findings.some((f) => f.code === "FINISHED_YIELD_INVALID")).toBe(true);
  });

  it("applies nutrient-specific retention only with justification", () => {
    const r = calculateFormulation({ ingredients: lemonLimeIngredients(true), finishedYield: yieldL, adjustments: [{ nutrientId: "sodium", retainedFraction: "0.5", justification: "" }] }, IDS);
    expect(r.findings.some((f) => f.code === "ADJUSTMENT_UNJUSTIFIED")).toBe(true);
    expect(r.nutrients.sodium.batchTotal!.toString()).toBe("52500");
  });

  it("24 fl oz (197% of RACC) is still a single serving", () => {
    const r = calculateFormulation({ ingredients: lemonLimeIngredients(true), finishedYield: yieldL }, IDS);
    const nf = buildNutritionFacts({ calculation: r, category: "sparkling", container: { value: "24", unit: "fl_oz_us", word: "bottle" }, energyMethod: "GENERAL_FACTORS_4_4_9" });
    expect(nf.serving.kind).toBe("single_serving");
  });

  it("flags dual-column containers (32 fl oz, 263% of RACC) as unsupported in Phase 1", () => {
    const r = calculateFormulation({ ingredients: lemonLimeIngredients(true), finishedYield: yieldL }, IDS);
    const nf = buildNutritionFacts({ calculation: r, category: "sparkling", container: { value: "32", unit: "fl_oz_us" }, energyMethod: "GENERAL_FACTORS_4_4_9" });
    expect(nf.serving.kind).toBe("dual_column_required");
    expect(nf.finalExportAllowed).toBe(false);
  });
});
