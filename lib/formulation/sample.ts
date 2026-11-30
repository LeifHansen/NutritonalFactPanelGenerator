import { ALLERGENS, type AllergenProfile } from "../labeling/allergens";
import type { NutrientValueInput } from "../calculations/engine";
import type { NutrientId } from "../nutrition/nutrients";
import { emptyDraft, newId, type DraftLine, type FormulationDraft, type IngredientProfile } from "./draft";

/**
 * FICTIONAL SAMPLE PROJECT. The product, brand and every ingredient value below are invented
 * round numbers for demonstrating the workflow. They are not supplier specifications, USDA data
 * or lab results, and `isSample` makes every export carry a SAMPLE marking.
 */
export const SAMPLE_NOTE = "Fictional sample data for demonstration only. Not a real supplier specification.";

const NUTRIENTS: NutrientId[] = ["total_fat", "saturated_fat", "trans_fat", "cholesterol", "sodium", "total_carbohydrate", "dietary_fiber", "total_sugars", "added_sugars", "protein", "vitamin_d", "calcium", "iron", "potassium"];

function nutrients(values: Partial<Record<NutrientId, string>>): IngredientProfile["nutrients"] {
  const out: IngredientProfile["nutrients"] = {};
  for (const n of NUTRIENTS) {
    const v = values[n];
    out[n] = (v === undefined || v === "0"
      ? { amount: "0", per: { value: "100", unit: "g" }, status: "explicit_zero" }
      : { amount: v, per: { value: "100", unit: "g" }, status: "supplier_declared" }) as NutrientValueInput;
  }
  return out;
}

const allFree = (): AllergenProfile => Object.fromEntries(ALLERGENS.map((a) => [a.id, { status: "free_from" as const }]));

function profile(name: string, values: Partial<Record<NutrientId, string>>, extra: Partial<IngredientProfile> = {}): IngredientProfile {
  return {
    id: newId(),
    name,
    source: "custom",
    addedSugar: "not_added",
    verification: "user_provided",
    sourceNote: SAMPLE_NOTE,
    nutrients: nutrients(values),
    allergens: allFree(),
    revision: 1,
    updatedAt: new Date().toISOString(),
    ...extra,
  };
}

const line = (name: string, quantity: string, unit: DraftLine["unit"], p: IngredientProfile): DraftLine => ({ lineId: newId(), name, quantity, unit, profile: p });

export function sampleDraft(): FormulationDraft {
  const d = emptyDraft();
  return {
    ...d,
    isSample: true,
    productName: "Orchard Fizz Lemon Cherry Sparkling Water (sample)",
    brand: "Fruit Stand Sample Co. (fictional)",
    sku: "SAMPLE-001",
    category: "sparkling",
    notes: SAMPLE_NOTE,
    finishedYield: { kind: "volume", value: "1000", unit: "L", finishedDensityGPerMl: "1.011" },
    container: { type: "can", value: "12", unit: "fl_oz_us", word: "can" },
    lines: [
      line("Carbonated water", "975", "L", profile("Carbonated water (sample)", {}, { densityGPerMl: "1", declarationName: "Carbonated water" })),
      line("Cane sugar", "28", "kg", profile("Cane sugar (sample)", { total_carbohydrate: "100", total_sugars: "100", added_sugars: "100" }, { addedSugar: "added", declarationName: "Cane sugar" })),
      line("Lemon juice concentrate", "6", "kg", profile("Lemon juice concentrate (sample)", { total_carbohydrate: "30", total_sugars: "10", potassium: "800", sodium: "20" }, { declarationName: "Lemon juice concentrate" })),
      line("Citric acid", "1.2", "kg", profile("Citric acid (sample)", {}, { declarationName: "Citric acid" })),
      line("Natural cherry flavor", "0.6", "kg", profile("Natural cherry flavor (sample)", {}, { role: "flavor", declarationName: "Natural flavor" })),
      line("Sodium citrate", "0.3", "kg", profile("Sodium citrate (sample)", { sodium: "30000" }, { declarationName: "Sodium citrate" })),
    ],
  };
}
