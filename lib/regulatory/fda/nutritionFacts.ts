import { Dec, dec } from "../../decimal";
import { CalculationResult, Finding, amountInPortion } from "../../calculations/engine";
import { NUTRIENTS, NutrientId } from "../../nutrition/nutrients";
import { Unit } from "../../units";
import { EnergyMethod, calculateDeclaredCalories } from "./calories";
import { DV_ADULTS_2016, PercentDv, calculateDailyValue } from "./dailyValues";
import { DeclaredValue, roundDeclaredNutrient } from "./rounding";
import { BEVERAGE_RACC, BeverageCategory, CATEGORY_TO_RACC, ServingDetermination, determineServingSize, householdMeasure } from "./serving";
import { FDA_RULESET_VERSION } from "./sources";

/** Mandatory declarations in label order (21 CFR 101.9(c), (d)). */
export const FDA_MANDATORY_ORDER: NutrientId[] = [
  "energy", "total_fat", "saturated_fat", "trans_fat", "cholesterol", "sodium",
  "total_carbohydrate", "dietary_fiber", "total_sugars", "added_sugars", "protein",
  "vitamin_d", "calcium", "iron", "potassium",
];

export interface NutritionFactsRow {
  nutrientId: NutrientId;
  name: string;
  unit: string;
  unroundedPerServing: Dec | null;
  declared: DeclaredValue | null;
  percentDv: PercentDv | null;
  perContainerUnrounded: Dec | null;
  per100mlUnrounded: Dec | null;
}

export interface NutritionFactsInput {
  calculation: CalculationResult;
  category: BeverageCategory;
  container: { value: string; unit: Unit; word?: string };
  energyMethod: EnergyMethod;
  /** Manual RACC/serving override with justification; always produces a review warning. */
  servingOverrideMl?: { value: string; justification: string };
}

export interface NutritionFactsResult {
  rulesetVersion: string;
  serving: ServingDetermination;
  servingSizeText: string;
  servingsPerContainerText: string;
  rows: NutritionFactsRow[];
  energy: ReturnType<typeof calculateDeclaredCalories>;
  findings: Finding[];
  /** False when any blocking finding exists: only clearly-marked draft exports are allowed. */
  finalExportAllowed: boolean;
  scopeStatement: string;
}

export const SCOPE_STATEMENT =
  "Passed all implemented checks for the FDA conventional-food Nutrition Facts module (standard vertical format, adults and children 4+). " +
  "This is not an FDA approval or a guarantee of compliance; rules marked for review have not been verified by a qualified regulatory professional.";

export function buildNutritionFacts(input: NutritionFactsInput): NutritionFactsResult {
  const findings: Finding[] = [...input.calculation.findings];
  const map = CATEGORY_TO_RACC[input.category];
  const racc = BEVERAGE_RACC.find((r) => r.id === map.raccId)!;
  if (!map.certain) findings.push({ code: "RACC_CATEGORY_REVIEW", severity: "warning", message: `RACC category for "${input.category}" needs review. ${map.note ?? ""}`.trim() });
  if (racc.reviewStatus === "needs_verification") findings.push({ code: "RACC_VALUE_UNVERIFIED", severity: "warning", message: `RACC value for "${racc.productCategory}" has not been verified against the current 21 CFR 101.12 table.` });

  const serving = determineServingSize({ value: input.container.value, unit: input.container.unit }, input.servingOverrideMl ? Number(input.servingOverrideMl.value) : racc.raccMl);
  if (input.servingOverrideMl) {
    findings.push({ code: "SERVING_OVERRIDE", severity: "warning", message: `Serving size overridden: ${input.servingOverrideMl.justification}` });
  }
  if (serving.kind === "dual_column_required") {
    findings.push({ code: "DUAL_COLUMN_REQUIRED", severity: "blocking", message: "This container holds 200–300% of the RACC and requires a dual-column label (21 CFR 101.9(e)(6)). Dual-column rendering is planned for Phase 2." });
  }

  const servingMl = serving.servingMl;
  const containerMl = serving.containerMl;
  const per = (nid: NutrientId, ml: Dec) => amountInPortion(input.calculation, nid, { value: ml, unit: "mL" });

  const energy = calculateDeclaredCalories(input.energyMethod, {
    protein: per("protein", servingMl),
    totalCarbohydrate: per("total_carbohydrate", servingMl),
    totalFat: per("total_fat", servingMl),
    allulose: input.calculation.nutrients.allulose ? per("allulose", servingMl) : dec(0),
    sugarAlcohols: input.calculation.nutrients.sugar_alcohols ? per("sugar_alcohols", servingMl) : dec(0),
    ingredientEnergy: input.calculation.nutrients.energy ? per("energy", servingMl) : null,
  });
  findings.push(...energy.findings);

  const servingsFactor = containerMl.div(servingMl);
  const rows: NutritionFactsRow[] = FDA_MANDATORY_ORDER.map((nid) => {
    const unrounded = nid === "energy" ? energy.kcal : per(nid, servingMl);
    return {
      nutrientId: nid,
      name: NUTRIENTS[nid].name,
      unit: NUTRIENTS[nid].unit,
      unroundedPerServing: unrounded,
      declared: unrounded === null ? null : roundDeclaredNutrient(nid, unrounded),
      percentDv: unrounded === null ? null : calculateDailyValue(nid, unrounded, DV_ADULTS_2016),
      perContainerUnrounded: unrounded === null ? null : unrounded.mul(servingsFactor),
      per100mlUnrounded: unrounded === null ? null : unrounded.div(servingMl).mul(100),
    };
  });
  for (const r of rows) {
    if (r.declared === null && !findings.some((f) => f.nutrientId === r.nutrientId && f.severity === "blocking")) {
      findings.push({ code: "DECLARATION_UNAVAILABLE", severity: "blocking", nutrientId: r.nutrientId, message: `${r.name} cannot be declared because its value is unknown.` });
    }
    if (r.declared?.reviewStatus === "needs_verification") {
      findings.push({ code: "RULE_NEEDS_VERIFICATION", severity: "warning", nutrientId: r.nutrientId, message: `Rounding rule ${r.declared.ruleId} must be verified against current 21 CFR 101.9 before final use.` });
    }
  }

  // Added sugars cannot exceed total sugars (consistency check).
  const ts = rows.find((r) => r.nutrientId === "total_sugars")?.unroundedPerServing;
  const as = rows.find((r) => r.nutrientId === "added_sugars")?.unroundedPerServing;
  if (ts && as && as.gt(ts)) findings.push({ code: "ADDED_EXCEEDS_TOTAL_SUGARS", severity: "blocking", message: "Added sugars exceed total sugars. Check ingredient sugar classification." });

  const servingSizeText = serving.kind === "single_serving" ? householdMeasure(servingMl, input.container.word ?? "container") : householdMeasure(servingMl);
  const servingsPerContainerText = serving.kind === "multi_serving" ? serving.servingsDisplay : "1";

  return {
    rulesetVersion: FDA_RULESET_VERSION,
    serving,
    servingSizeText,
    servingsPerContainerText,
    rows,
    energy,
    findings,
    finalExportAllowed: !findings.some((f) => f.severity === "blocking"),
    scopeStatement: SCOPE_STATEMENT,
  };
}
