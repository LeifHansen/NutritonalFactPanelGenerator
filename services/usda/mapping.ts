import { NUTRIENTS, NutrientId } from "@/lib/nutrition/nutrients";
import type { NutrientValueInput } from "@/lib/calculations/engine";
import { dec } from "@/lib/decimal";

/**
 * Normalizes USDA FoodData Central records into the engine's nutrient format.
 *
 * Rules:
 *  - Only nutrient numbers listed in NUTRIENTS[*].usdaNutrientNumbers are mapped.
 *  - A nutrient the record does not report becomes status "unknown" (never zero).
 *  - Units are converted only between mass units (g/mg/mcg); anything else is rejected.
 *  - Foundation and SR Legacy values are per 100 g. Branded values are per 100 g or per 100 mL
 *    depending on servingSizeUnit, so the basis is set accordingly.
 *  - Added sugars are only reported for some Branded foods; otherwise they stay unknown and the
 *    user must classify the ingredient.
 */
export type UsdaDataType = "Foundation" | "SR Legacy" | "Branded" | "Survey (FNDDS)" | string;

export interface UsdaNutrientRaw {
  number: string;
  name: string;
  unitName: string;
  amount: number | null;
}

export interface UsdaFoodNormalized {
  fdcId: number;
  description: string;
  dataType: UsdaDataType;
  brandOwner?: string;
  publishedDate?: string;
  basis: { value: number; unit: "g" | "mL" };
  nutrients: Partial<Record<NutrientId, NutrientValueInput>>;
  unmapped: UsdaNutrientRaw[];
  warnings: string[];
}

/** Accepts either search-result nutrients or full food-detail nutrients. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function readRawNutrients(food: any): UsdaNutrientRaw[] {
  const list = Array.isArray(food?.foodNutrients) ? food.foodNutrients : [];
  const out: UsdaNutrientRaw[] = [];
  for (const n of list) {
    if (n?.nutrient) {
      out.push({ number: String(n.nutrient.number ?? ""), name: String(n.nutrient.name ?? ""), unitName: String(n.nutrient.unitName ?? ""), amount: typeof n.amount === "number" ? n.amount : null });
    } else if (n?.nutrientNumber !== undefined) {
      out.push({ number: String(n.nutrientNumber), name: String(n.nutrientName ?? ""), unitName: String(n.unitName ?? ""), amount: typeof n.value === "number" ? n.value : null });
    }
  }
  return out;
}

const UNIT_TO_G: Record<string, string> = { G: "1", MG: "0.001", UG: "0.000001", MCG: "0.000001", "µG": "0.000001" };
const CANON_TO_G: Record<string, string> = { g: "1", mg: "0.001", mcg: "0.000001" };

function convertAmount(amount: number, fromUnit: string, toCanon: string): string | null {
  const f = fromUnit.toUpperCase();
  if (toCanon === "kcal") return f === "KCAL" ? String(amount) : null;
  const from = UNIT_TO_G[f];
  const to = CANON_TO_G[toCanon];
  if (!from || !to) return null;
  return dec(amount).mul(from).div(to).toString();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeUsdaFood(food: any): UsdaFoodNormalized {
  const warnings: string[] = [];
  const raw = readRawNutrients(food);
  const dataType: string = food?.dataType ?? "unknown";
  let basis: UsdaFoodNormalized["basis"] = { value: 100, unit: "g" };
  if (dataType === "Branded") {
    const u = String(food?.servingSizeUnit ?? "").toLowerCase();
    if (u === "ml" || u === "mlt") basis = { value: 100, unit: "mL" };
    else if (u !== "g" && u !== "grm") warnings.push(`Branded record has serving unit "${food?.servingSizeUnit ?? "none"}"; per-100 g basis assumed and must be reviewed.`);
  }
  const byNumber = new Map(raw.map((r) => [r.number, r]));
  const nutrients: UsdaFoodNormalized["nutrients"] = {};
  const used = new Set<string>();
  for (const def of Object.values(NUTRIENTS)) {
    const hit = def.usdaNutrientNumbers.map((n) => byNumber.get(n)).find((r) => r && r.amount !== null);
    const source = `USDA FDC ${food?.fdcId} (${dataType})`;
    if (!hit || hit.amount === null) {
      nutrients[def.id] = { amount: null, per: { value: basis.value, unit: basis.unit }, status: "unknown", source };
      continue;
    }
    used.add(hit.number);
    const amt = convertAmount(hit.amount, hit.unitName, def.unit);
    if (amt === null) {
      warnings.push(`${def.name}: USDA unit "${hit.unitName}" cannot be converted to ${def.unit}; left unknown.`);
      nutrients[def.id] = { amount: null, per: { value: basis.value, unit: basis.unit }, status: "unknown", source };
      continue;
    }
    nutrients[def.id] = { amount: amt, per: { value: basis.value, unit: basis.unit }, status: "database_derived", source };
  }
  if (!byNumber.get("208") && (byNumber.get("957") || byNumber.get("958"))) {
    warnings.push("Energy is reported only as Atwater general/specific factors (957/958); energy left unknown. Calories are calculated from macronutrients.");
  }
  return {
    fdcId: Number(food?.fdcId),
    description: String(food?.description ?? ""),
    dataType,
    brandOwner: food?.brandOwner,
    publishedDate: food?.publishedDate ?? food?.publicationDate,
    basis,
    nutrients,
    unmapped: raw.filter((r) => !used.has(r.number)),
    warnings,
  };
}
