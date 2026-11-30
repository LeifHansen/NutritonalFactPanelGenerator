/**
 * SYNTHETIC TEST FIXTURE — not real nutritional data and not a validated label.
 * Mirrors the "Lemon Lime Sparkling Water" example batch sheet in the product spec.
 * Nutrient values are round illustrative numbers chosen to make expected results easy to
 * verify by hand. They must never be shown to users as real ingredient data.
 */
import type { FormulationIngredientInput, NutrientValueInput } from "@/lib/calculations/engine";
import type { NutrientId } from "@/lib/nutrition/nutrients";

const per100g = (amount: string | null, status: NutrientValueInput["status"] = "supplier_declared"): NutrientValueInput => ({ amount, per: { value: 100, unit: "g" }, status });
const zero = (): NutrientValueInput => ({ amount: "0", per: { value: 100, unit: "g" }, status: "explicit_zero" });

const ALL_ZERO = (overrides: Partial<Record<NutrientId, NutrientValueInput>> = {}) => ({
  total_fat: zero(), saturated_fat: zero(), trans_fat: zero(), cholesterol: zero(), sodium: zero(),
  total_carbohydrate: zero(), dietary_fiber: zero(), total_sugars: zero(), added_sugars: zero(), protein: zero(),
  vitamin_d: zero(), calcium: zero(), iron: zero(), potassium: zero(), ...overrides,
});

export const lemonLimeIngredients = (includeLemonFlavorData: boolean): FormulationIngredientInput[] => [
  { lineId: "water", ingredientVersionId: "syn-water", name: "Filtered water", quantity: { value: 950, unit: "L" }, densityGPerMl: "1", nutrients: ALL_ZERO() },
  { lineId: "sugar", ingredientVersionId: "syn-sugar", name: "Cane sugar", quantity: { value: 25, unit: "kg" }, nutrients: ALL_ZERO({ total_carbohydrate: per100g("100"), total_sugars: per100g("100"), added_sugars: per100g("100") }) },
  { lineId: "citric", ingredientVersionId: "syn-citric", name: "Citric acid", quantity: { value: "1.25", unit: "kg" }, nutrients: ALL_ZERO() },
  { lineId: "lemon", ingredientVersionId: "syn-lemon", name: "Natural lemon flavor", quantity: { value: "0.75", unit: "kg" }, nutrients: includeLemonFlavorData ? ALL_ZERO() : {} },
  { lineId: "lime", ingredientVersionId: "syn-lime", name: "Natural lime flavor", quantity: { value: "0.50", unit: "kg" }, nutrients: ALL_ZERO() },
  // synthetic: 30 g sodium per 100 g (≈ trisodium citrate dihydrate is ~23%; value chosen for easy math)
  { lineId: "nacit", ingredientVersionId: "syn-nacit", name: "Sodium citrate", quantity: { value: "0.35", unit: "kg" }, nutrients: ALL_ZERO({ sodium: per100g("30000") }) },
];
