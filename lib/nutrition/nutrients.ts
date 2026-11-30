/**
 * Nutrient definitions used by the calculation engine. Identifiers are internal and stable.
 * `usdaNutrientNumbers` maps to FoodData Central nutrient numbers (nutrient.number) for import.
 */
export type NutrientUnit = "kcal" | "g" | "mg" | "mcg";

export interface NutrientDefinition {
  id: NutrientId;
  name: string;
  unit: NutrientUnit;
  /** Mandatory on the FDA Nutrition Facts label for conventional foods (21 CFR 101.9(c)). */
  fdaMandatory: boolean;
  usdaNutrientNumbers: string[];
}

export const NUTRIENT_IDS = [
  "energy", "total_fat", "saturated_fat", "trans_fat", "cholesterol", "sodium",
  "total_carbohydrate", "dietary_fiber", "total_sugars", "added_sugars", "protein",
  "vitamin_d", "calcium", "iron", "potassium",
  // voluntary / supporting
  "allulose", "sugar_alcohols",
] as const;
export type NutrientId = (typeof NUTRIENT_IDS)[number];

export const NUTRIENTS: Record<NutrientId, NutrientDefinition> = {
  energy: { id: "energy", name: "Calories", unit: "kcal", fdaMandatory: true, usdaNutrientNumbers: ["208"] },
  total_fat: { id: "total_fat", name: "Total Fat", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["204"] },
  saturated_fat: { id: "saturated_fat", name: "Saturated Fat", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["606"] },
  trans_fat: { id: "trans_fat", name: "Trans Fat", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["605"] },
  cholesterol: { id: "cholesterol", name: "Cholesterol", unit: "mg", fdaMandatory: true, usdaNutrientNumbers: ["601"] },
  sodium: { id: "sodium", name: "Sodium", unit: "mg", fdaMandatory: true, usdaNutrientNumbers: ["307"] },
  total_carbohydrate: { id: "total_carbohydrate", name: "Total Carbohydrate", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["205"] },
  dietary_fiber: { id: "dietary_fiber", name: "Dietary Fiber", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["291"] },
  total_sugars: { id: "total_sugars", name: "Total Sugars", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["269", "269.3"] },
  // USDA does not report added sugars for Foundation/SR Legacy foods; must come from classification.
  added_sugars: { id: "added_sugars", name: "Added Sugars", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["539"] },
  protein: { id: "protein", name: "Protein", unit: "g", fdaMandatory: true, usdaNutrientNumbers: ["203"] },
  vitamin_d: { id: "vitamin_d", name: "Vitamin D", unit: "mcg", fdaMandatory: true, usdaNutrientNumbers: ["328"] },
  calcium: { id: "calcium", name: "Calcium", unit: "mg", fdaMandatory: true, usdaNutrientNumbers: ["301"] },
  iron: { id: "iron", name: "Iron", unit: "mg", fdaMandatory: true, usdaNutrientNumbers: ["303"] },
  potassium: { id: "potassium", name: "Potassium", unit: "mg", fdaMandatory: true, usdaNutrientNumbers: ["306"] },
  allulose: { id: "allulose", name: "Allulose", unit: "g", fdaMandatory: false, usdaNutrientNumbers: [] },
  sugar_alcohols: { id: "sugar_alcohols", name: "Sugar Alcohols", unit: "g", fdaMandatory: false, usdaNutrientNumbers: ["299"] },
};

/**
 * Value status of a nutrient record. UNKNOWN is never treated as zero.
 */
export type ValueStatus =
  | "analytical" | "supplier_declared" | "database_derived" | "calculated" | "estimated"
  | "explicit_zero" | "below_detection_limit" | "trace" | "unknown" | "not_applicable";

export const KNOWN_STATUSES: ValueStatus[] = [
  "analytical", "supplier_declared", "database_derived", "calculated", "estimated",
  "explicit_zero", "below_detection_limit", "trace", "not_applicable",
];
